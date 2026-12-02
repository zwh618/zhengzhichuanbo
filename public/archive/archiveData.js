// Edit paths here. All media paths resolve from the site's HTML directory.
(() => {
  const folder = './public/assets/archive/';
  const materials = {
    mv: {number:'01', category:'竞选歌曲', title:'Rambai Makashinga', english:'OUR LAND IS OUR PROSPERITY', cover:'mv-cover.webp', mediaType:'video', videoSrc:'', embedUrl:'', sourceUrl:'', status:'视频素材待添加'},
    poster: {number:'02', category:'政治海报', title:'谁在“出卖”津巴布韦？', english:'ZIMBABWE WILL NEVER BE A COLONY AGAIN', cover:'poster-cover.webp', original:'./public/assets/2002-campaign-poster.png', mediaType:'image', sourceUrl:'', status:'原图'},
    documentary: {number:'03', category:'纪录片资料', title:'2002 年津巴布韦大选', english:'INTERVIEWS / ZIMBABWE', cover:'doc-moyo.webp', mediaType:'video', videoSrc:'', embedUrl:'', sourceUrl:'', status:'视频素材待添加', timestamps:{mutasa:null,moyo:null,tsvangirai:null}}
  };
  const entries = [
    ['mv-cover','mv','歌曲的片尾题字','mv-cover.webp','党徽下的英文标语把土地与繁荣连在一起。',''],
    ['poster-full','poster','谁在“出卖”津巴布韦？','poster-cover.webp','黑白漫画下方连续五次出现同一句命令。',''],
    ['street-posters','','街头的两张竞选海报','street-posters.webp','一名男子把竞选海报贴在另一张海报下方。'],
    ['mv-dance','mv','从舞步到收获','mv-dance.webp','两名舞者在树影下相对起舞。','visuals'],
    ['rally','','集会中的旗帜','rally.webp','人群上方的旗帜印着穆加贝的肖像。'],
    ['doc-cover','documentary','镜头中的土地改革','doc-moyo.webp','纪录片采访中的乔纳森·莫约。',''],
    ['poster-cup','poster','茶杯里的土地','poster-cup.webp','一张标有 LAND 的地图出现在茶杯里。','cup'],
    ['press','','报纸与街头海报','press.webp','读者手中的报纸与墙上的竞选肖像同框。'],
    ['mutasa','documentary','穆塔萨谈罗得西亚','doc-mutasa.webp','迪迪穆斯·穆塔萨接受采访。','mutasa'],
    ['ballots','','打开票箱','ballots.webp','选票从木箱中倒在计票桌上。'],
    ['tsvangirai','documentary','茨万吉拉伊谈法治','doc-tsvangirai.webp','茨万吉拉伊在户外接受采访。','tsvangirai'],
    ['independence','','庆祝独立','independence.webp','黑白照片中，人群举起双手与领袖的照片。']
  ];
  const items = entries.map(([id, key, title, file, description, targetSection = '']) => {
    const material = materials[key];
    const detailRoute = material ? './archive-detail.html#'+key+(targetSection ? '/'+targetSection : '') : '';
    const subtitle = material ? '档案 '+material.number+' ／ '+material.category : '现场照片';
    const cover = folder+file;
    return {id, title, subtitle, category:material?.category || '现场照片', cover, src:cover, alt:description,
      description, detailRoute, targetSection, mediaType:material?.mediaType || 'image', videoSrc:material?.videoSrc || '',
      sourceUrl:material?.sourceUrl || '', status:material?.status || '背景材料'};
  });
  window.PoliticalArchive = {folder, materials, items};
})();
