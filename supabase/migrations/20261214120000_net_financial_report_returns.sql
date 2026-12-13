-- Keep cashier and product report figures net of sales returns.
create or replace function public.pos_financial_report(
  p_business_id uuid,
  p_branch_id uuid,
  p_start_date date,
  p_end_date date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  if not public.pos_has_permission(p_business_id, 'view_reports') then
    raise exception 'You are not allowed to view financial reports';
  end if;
  if p_start_date is null or p_end_date is null or p_end_date <= p_start_date
    or p_end_date - p_start_date > 366 then
    raise exception 'Choose a valid report period of up to 366 days';
  end if;
  if not exists (
    select 1 from public.branches
    where id = p_branch_id and business_id = p_business_id
  ) then
    raise exception 'The selected branch is unavailable';
  end if;

  select jsonb_build_object(
    'period', jsonb_build_object('start', p_start_date, 'end', p_end_date),
    'summary', (
      select jsonb_build_object(
        'sales_total', coalesce((
          select sum(sale.total) from public.sales as sale
          where sale.business_id = p_business_id and sale.branch_id = p_branch_id
            and sale.created_at >= p_start_date
            and sale.created_at < p_end_date
        ), 0),
        'refund_total', coalesce((
          select sum(ret.refund_amount) from public.sales_returns as ret
          where ret.business_id = p_business_id and ret.branch_id = p_branch_id
            and ret.created_at >= p_start_date
            and ret.created_at < p_end_date
        ), 0),
        'gross_profit', coalesce((
          select sum(sale.profit) from public.sales as sale
          where sale.business_id = p_business_id and sale.branch_id = p_branch_id
            and sale.created_at >= p_start_date and sale.created_at < p_end_date
        ), 0) - coalesce((
          select sum(ret.refund_amount - coalesce(returned.tax_refund_total, 0)
            - coalesce(returned.restocked_cost, 0))
          from public.sales_returns as ret
          left join lateral (
            select sum(item.unit_cost * item.quantity) filter (where item.restocked) as restocked_cost,
              sum(item.tax_refund_amount) as tax_refund_total
            from public.sales_return_items as item
            where item.return_id = ret.id
          ) as returned on true
          where ret.business_id = p_business_id and ret.branch_id = p_branch_id
            and ret.created_at >= p_start_date and ret.created_at < p_end_date
        ), 0),
        'expenses_total', coalesce((
          select sum(expense.amount) from public.expenses as expense
          where expense.business_id = p_business_id and expense.branch_id = p_branch_id
            and expense.expense_date >= p_start_date
            and expense.expense_date < p_end_date
        ), 0)
      )
    ),
    'daily_sales', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'date', days.day::date,
        'sales', coalesce(daily.sales_total, 0),
        'expenses', coalesce(daily.expenses_total, 0),
        'profit', coalesce(daily.profit_total, 0)
      ) order by days.day), '[]'::jsonb)
      from generate_series(p_start_date, p_end_date - 1, interval '1 day') as days(day)
      left join lateral (
        select
          (select sum(sale.total) from public.sales as sale
            where sale.business_id = p_business_id and sale.branch_id = p_branch_id
              and sale.created_at >= days.day and sale.created_at < days.day + interval '1 day')
            - coalesce((select sum(ret.refund_amount) from public.sales_returns as ret
              where ret.business_id = p_business_id and ret.branch_id = p_branch_id
                and ret.created_at >= days.day and ret.created_at < days.day + interval '1 day'), 0)
            as sales_total,
          (select sum(expense.amount) from public.expenses as expense
            where expense.business_id = p_business_id and expense.branch_id = p_branch_id
              and expense.expense_date = days.day::date) as expenses_total,
          coalesce((select sum(sale.profit) from public.sales as sale
            where sale.business_id = p_business_id and sale.branch_id = p_branch_id
              and sale.created_at >= days.day and sale.created_at < days.day + interval '1 day')
            , 0) - coalesce((
              select sum(ret.refund_amount - coalesce(returned.tax_refund_total, 0)
                - coalesce(returned.restocked_cost, 0))
              from public.sales_returns as ret
              left join lateral (
                select sum(item.unit_cost * item.quantity) filter (where item.restocked) as restocked_cost,
                  sum(item.tax_refund_amount) as tax_refund_total
                from public.sales_return_items as item
                where item.return_id = ret.id
              ) as returned on true
              where ret.business_id = p_business_id and ret.branch_id = p_branch_id
                and ret.created_at >= days.day
                and ret.created_at < days.day + interval '1 day'
            ), 0) as profit_total
      ) as daily on true
    ),
    'cashier_performance', (
      select coalesce(jsonb_agg(to_jsonb(performance)), '[]'::jsonb)
      from (
        select sale.cashier_id, sale.cashier_email,
          count(*) as transaction_count,
          sum(sale.total - coalesce(returned.refund_total, 0)) as sales_total,
          sum(sale.profit - coalesce(returned.profit_reduction, 0)) as gross_profit
        from public.sales as sale
        left join lateral (
          select
            sum(ret.refund_amount) as refund_total,
            sum(ret.refund_amount - coalesce(items.tax_refund_total, 0)
              - coalesce(items.restocked_cost, 0)) as profit_reduction
          from public.sales_returns as ret
          left join lateral (
            select
              sum(item.unit_cost * item.quantity) filter (where item.restocked) as restocked_cost,
              sum(item.tax_refund_amount) as tax_refund_total
            from public.sales_return_items as item
            where item.return_id = ret.id
          ) as items on true
          where ret.sale_id = sale.id
        ) as returned on true
        where sale.business_id = p_business_id and sale.branch_id = p_branch_id
          and sale.created_at >= p_start_date and sale.created_at < p_end_date
        group by sale.cashier_id, sale.cashier_email
        order by sales_total desc
      ) as performance
    ),
    'top_products', (
      select coalesce(jsonb_agg(to_jsonb(top_product)), '[]'::jsonb)
      from (
        select item.product_name,
          sum(item.quantity - coalesce(returned.quantity, 0)) as quantity_sold,
          sum(item.line_total - coalesce(returned.net_refund, 0)) as gross_sales
        from public.sale_items as item
        join public.sales as sale on sale.id = item.sale_id
          and sale.business_id = item.business_id
        left join lateral (
          select
            sum(return_item.quantity) as quantity,
            sum(return_item.unit_price * return_item.quantity
              - return_item.tax_refund_amount) as net_refund
          from public.sales_return_items as return_item
          where return_item.sale_item_id = item.id
        ) as returned on true
        where sale.business_id = p_business_id and sale.branch_id = p_branch_id
          and sale.created_at >= p_start_date and sale.created_at < p_end_date
        group by item.product_name
        order by quantity_sold desc
        limit 10
      ) as top_product
    ),
    'expense_categories', (
      select coalesce(jsonb_agg(to_jsonb(category_total)), '[]'::jsonb)
      from (
        select coalesce(category.name, 'Tanpa kategori') as category,
          sum(expense.amount) as total
        from public.expenses as expense
        left join public.expense_categories as category
          on category.id = expense.category_id and category.business_id = expense.business_id
        where expense.business_id = p_business_id and expense.branch_id = p_branch_id
          and expense.expense_date >= p_start_date and expense.expense_date < p_end_date
        group by category.name
        order by total desc
      ) as category_total
    )
  ) into v_result;
  return v_result;
end;
$function$;
