/* Reference direction: clean, dense business dashboard inspired by the supplied TeamHub layout. */
(function(){
 const originalDashboard=dashboard;
 dashboard=function(){
  const total=transactions.reduce((a,t)=>a+t.total,0),count=transactions.length;
  const days=['Sen','Sel','Rab','Kam','Jum','Sab','Min'];
  const bars=[36,55,43,72,50,88,65];
  const statData=[
   ['Penjualan Hari Ini',money(total),'↗','Dari transaksi tercatat'],
   ['Total Transaksi',String(count),'▤','Transaksi tersimpan'],
   ['Produk Terdaftar',String(products.length),'▦','Dalam katalog toko'],
   ['Estimasi Laba','—','⌁','Menunggu data modal']
  ];
  return `<div class="welcome"><div><div class="eyebrow">POSTLY / RINGKASAN BISNIS</div><h1>Selamat datang kembali</h1><p>Pantau aktivitas dan performa tokomu dari satu tempat.</p></div><button class="btn primary" onclick="go('pos')">＋ Transaksi Baru</button></div>
  <div class="grid stats">${statData.map(s=>`<div class="card stat"><div class="stathead">${s[0]}<span class="staticon">${s[2]}</span></div><div class="statval">${s[1]}</div><div class="trend">${s[3]}</div></div>`).join('')}</div>
  <div class="grid dashgrid"><div class="card panel"><div class="panelhead"><div><h3>Ringkasan Penjualan</h3><p>Perbandingan performa penjualan tokomu</p></div><select class="select" aria-label="Periode grafik"><option>7 hari terakhir</option><option>30 hari terakhir</option></select></div><div class="chart" id="rk-sales-chart">${bars.map((v,i)=>`<div class="barwrap"><div class="bar" style="height:${v}%"></div><div class="bar alt" style="height:${Math.max(10,v-18)}%"></div><span class="barlabel">${days[i]}</span></div>`).join('')}</div><div class="legend"><span><i></i>Periode ini</span><span><i class="pale"></i>Periode lalu</span></div></div>
  <div class="card panel"><div class="panelhead"><div><h3>Aktivitas Terbaru</h3><p>Pembaruan operasional toko</p></div><button class="btn ghost" style="padding:7px 10px;font-size:10px" onclick="go('audit')">Lihat semua</button></div><div class="activity">${[['↗','Transaksi berhasil','Belum ada transaksi','—'],['▤','Stok produk','Belum ada perubahan stok','—'],['♙','Karyawan','Belum ada aktivitas tim','—'],['▣','Pembayaran','Menunggu transaksi pertama','—']].map(a=>`<div class="activityrow"><div class="activityico">${a[0]}</div><div><b>${a[1]}</b><small>${a[2]}</small></div><time>${a[3]}</time></div>`).join('')}</div></div></div>
  <div class="grid bottomgrid"><div class="card panel"><div class="panelhead"><div><h3>Transaksi Terbaru</h3><p>Aktivitas penjualan yang baru dicatat</p></div><button class="btn ghost" style="padding:7px 10px;font-size:10px" onclick="go('transactions')">Lihat semua</button></div>${transactionTable(5)}</div><div class="card panel"><div class="panelhead"><div><h3>Akses Cepat</h3><p>Menu operasional utama</p></div></div><div class="grid quicktiles">${[['▣','Kasir','pos'],['＋','Tambah Produk','products'],['▥','Laporan','reports'],['⚙','Pengaturan','settings']].map(x=>`<button class="quicktile" onclick="${x[2]==='products'?'productModal()':`go('${x[2]}')`}" aria-label="${x[1]}"><span>${x[0]}</span><b>${x[1]}</b></button>`).join('')}</div></div></div>`;
 };
 const observeChart=()=>{const chart=document.getElementById('rk-sales-chart');if(!chart)return;const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;if(reduced){chart.classList.add('rk-chart-visible');return;}if(!('IntersectionObserver'in window)){chart.classList.add('rk-chart-visible');return;}const io=new IntersectionObserver(entries=>{entries.forEach(entry=>{if(entry.isIntersecting){chart.classList.add('rk-chart-visible');io.disconnect();}})},{threshold:.28});io.observe(chart);};
 const prevRender=render;
 render=function(){prevRender();observeChart();};
})();
