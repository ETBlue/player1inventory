// The template stores (catalog templates design 6.6.1, "Kept"; plan PR T1a,
// task T1a.6). Loaded on demand, never in the main bundle.
//
// The owner's rule (design 6.1): no store whose parent company or a major
// shareholder is a company or capital from China; Hong Kong after 1997 counts
// as China; a brand run from Hong Kong for Asia is judged by its GLOBAL
// headquarters. The stores left out are in design 6.6.2, and
// `template.test.ts` fails if one of them comes back.
//
// Links: official pages only (the brand's own domain, or its official page on
// a shop platform). Each URL was opened on 2026-12-11; the PR lists the ones a
// script could not open. A link the site gives twice (one site is both the
// website and the shop) is written once, as `website`: `checkLinks` drops a
// repeated URL.
//
// The 14 stores kept from template v1 keep their keys. Their names are the
// brand's own writing (design 6.6.1; owner decision 2026-12-12), so some
// differ from v1 (Poya → POYA, 義美食品 → 義美). `template.test.ts` pins them.

import type { TemplateVendor } from './types'

export const templateVendors: TemplateVendor[] = [
  // Supermarkets and hypermarkets
  {
    key: 'px-mart',
    names: { en: 'PX Mart', tw: '全聯福利中心' },
    kind: 'supermarket',
    links: [
      { url: 'https://www.pxmart.com.tw', kind: 'website' },
      { url: 'https://pxbox.es.pxmart.com.tw', kind: 'online-shop' },
      {
        url: 'https://www.pxmart.com.tw/customer-service/stores',
        kind: 'store-list',
      },
    ],
  },
  {
    key: 'mega-pxmart',
    names: { en: 'MEGA PXMART', tw: '大全聯' },
    kind: 'hypermarket',
    links: [
      { url: 'https://www.pxmart.com.tw/mega', kind: 'website' },
      { url: 'https://pxbox.es.pxmart.com.tw', kind: 'online-shop' },
    ],
  },
  {
    key: 'prosperity-plaza',
    // EN name and website: owner decision 2026-12-24. The title of the home
    // page https://www.uni-prosperity.com.tw/ is "歡迎光臨 萬家福｜Welcome to
    // PROSPERiTY-PLAZA"; /hyper/ is the 萬家福 page
    names: { en: 'PROSPERiTY-PLAZA', tw: '萬家福' },
    kind: 'hypermarket',
    links: [
      { url: 'https://www.uni-prosperity.com.tw/hyper/', kind: 'website' },
      { url: 'https://online.uni-prosperity.com.tw', kind: 'online-shop' },
      { url: 'https://www.uni-prosperity.com.tw/stores/', kind: 'store-list' },
    ],
  },
  {
    key: 'uni-prosperity',
    names: { en: 'Uni-PROSPERiTY', tw: '樂家康' },
    kind: 'supermarket',
    links: [
      // The 樂家康 page (owner decision 2026-12-24)
      { url: 'https://www.uni-prosperity.com.tw/market/', kind: 'website' },
      { url: 'https://online.uni-prosperity.com.tw', kind: 'online-shop' },
      { url: 'https://www.uni-prosperity.com.tw/stores/', kind: 'store-list' },
    ],
  },
  {
    key: 'mia-cbon',
    names: { en: "Mia C'bon", tw: "Mia C'bon" },
    kind: 'supermarket',
    links: [{ url: 'https://www.miacbon.com.tw', kind: 'website' }],
  },
  {
    key: 'simple-mart',
    names: { en: 'Simple Mart', tw: '美廉社' },
    kind: 'supermarket',
    links: [{ url: 'https://www.simplemart.com.tw', kind: 'website' }],
  },
  {
    key: 'a-mart',
    names: { en: 'a.mart', tw: '愛買' },
    kind: 'hypermarket',
    links: [
      { url: 'https://www.fe-amart.com.tw', kind: 'website' },
      {
        url: 'https://www.fe-amart.com.tw/index.php/store',
        kind: 'store-list',
      },
    ],
  },
  {
    key: 'lopia',
    names: { en: 'LOPIA', tw: 'LOPIA' },
    kind: 'supermarket',
    links: [],
  },
  {
    key: 'santa-cruz',
    names: { en: 'Santa Cruz', tw: '聖德科斯' },
    kind: 'supermarket',
    links: [
      { url: 'https://www.santacruz.com.tw', kind: 'website' },
      { url: 'https://shop.santacruz.com.tw', kind: 'online-shop' },
      {
        url: 'https://www.santacruz.com.tw/contact/store',
        kind: 'store-list',
      },
    ],
  },
  {
    // EN name: Funcom Supermarket (Wikipedia, "Funcom Supermarket"). Its
    // only online shop is on Shopee, so it has no online-shop link (owner
    // answer Q25).
    key: 'fengkang',
    names: { en: 'Funcom Supermarket', tw: '楓康超市' },
    kind: 'supermarket',
    links: [
      { url: 'https://www.supermarket.com.tw', kind: 'website' },
      {
        url: 'https://www.supermarket.com.tw/store-locator',
        kind: 'store-list',
      },
    ],
  },

  // Warehouse
  {
    key: 'costco',
    names: { en: 'Costco', tw: '好市多' },
    kind: 'warehouse',
    links: [
      { url: 'https://www.costco.com.tw', kind: 'website' },
      { url: 'https://www.costco.com.tw/store-finder', kind: 'store-list' },
    ],
  },

  // Convenience stores
  {
    key: '7-eleven',
    names: { en: '7-ELEVEN', tw: '統一超商 7-ELEVEN' },
    kind: 'convenience',
    links: [
      { url: 'https://www.7-11.com.tw', kind: 'website' },
      { url: 'https://emap.pcsc.com.tw', kind: 'store-list' },
    ],
  },
  {
    key: 'family-mart',
    names: { en: 'FamilyMart', tw: '全家便利商店' },
    kind: 'convenience',
    links: [
      { url: 'https://www.family.com.tw', kind: 'website' },
      {
        url: 'https://www.family.com.tw/enterprise/mall/',
        kind: 'online-shop',
      },
      { url: 'https://www.family.com.tw/Marketing/zh/Map', kind: 'store-list' },
    ],
  },
  {
    key: 'hi-life',
    names: { en: 'Hi-Life', tw: '萊爾富' },
    kind: 'convenience',
    links: [{ url: 'https://www.hilife.com.tw', kind: 'website' }],
  },
  {
    key: 'ok-mart',
    names: { en: 'OK mart', tw: 'OK超商' },
    kind: 'convenience',
    links: [
      { url: 'https://www.okmart.com.tw', kind: 'website' },
      {
        url: 'https://www.okmart.com.tw/convenient_shopSearch',
        kind: 'store-list',
      },
    ],
  },

  // Drugstores
  {
    key: 'cosmed',
    names: { en: 'COSMED', tw: '康是美' },
    kind: 'pharmacy',
    links: [
      { url: 'https://www.cosmed.com.tw', kind: 'website' },
      { url: 'https://shop.cosmed.com.tw', kind: 'online-shop' },
    ],
  },
  {
    key: 'poya',
    names: { en: 'POYA', tw: '寶雅' },
    kind: 'drugstore',
    links: [
      { url: 'https://www.poya.com.tw', kind: 'website' },
      { url: 'https://www.poyabuy.com.tw', kind: 'online-shop' },
      { url: 'https://www.poya.com.tw/store/', kind: 'store-list' },
    ],
  },
  {
    key: 'great-tree',
    names: { en: 'Great Tree Pharmacy', tw: '大樹藥局' },
    kind: 'pharmacy',
    links: [
      { url: 'https://www.greattree.com.tw', kind: 'website' },
      { url: 'https://shop.greattree.com.tw', kind: 'online-shop' },
      { url: 'https://www.greattree.com.tw/stores', kind: 'store-list' },
    ],
  },
  {
    key: 'medfirst',
    names: { en: 'Medfirst', tw: '杏一' },
    kind: 'pharmacy',
    links: [{ url: 'https://www.medfirst.com.tw', kind: 'website' }],
  },
  {
    // www.norbelbaby.com.tw forwards to the cyberbiz shop
    key: 'norbel',
    names: { en: 'Norbel', tw: '丁丁連鎖藥妝' },
    kind: 'pharmacy',
    links: [
      { url: 'https://www.norbelbaby.com.tw', kind: 'website' },
      { url: 'https://norbelbaby.cyberbiz.co', kind: 'online-shop' },
    ],
  },
  {
    key: 'japan-medical',
    names: { en: 'Japan Medical', tw: '日藥本舖' },
    kind: 'pharmacy',
    links: [{ url: 'https://www.jpmed.com.tw', kind: 'website' }],
  },
  {
    key: 'matsumoto-kiyoshi',
    names: { en: 'Matsumoto Kiyoshi', tw: '松本清' },
    kind: 'pharmacy',
    links: [],
  },

  // Home goods
  {
    key: 'ikea',
    names: { en: 'IKEA', tw: 'IKEA宜家家居' },
    kind: 'home-goods',
    links: [
      { url: 'https://www.ikea.com.tw', kind: 'website' },
      { url: 'https://www.ikea.com.tw/zh/store/index', kind: 'store-list' },
    ],
  },
  {
    key: 'nitori',
    names: { en: 'NITORI', tw: '宜得利家居' },
    kind: 'home-goods',
    links: [
      { url: 'https://www.nitori.com.tw', kind: 'website' },
      { url: 'https://www.nitori-net.tw', kind: 'online-shop' },
      { url: 'https://www.nitori.com.tw/service/store', kind: 'store-list' },
    ],
  },
  {
    // HOLA and 特力屋 are two brands of 特力集團: two rows (design 6.6.1
    // left it to the plan)
    key: 'hola',
    names: { en: 'HOLA', tw: 'HOLA 和樂家居' },
    kind: 'home-goods',
    links: [
      { url: 'https://www.hola.com.tw', kind: 'website' },
      { url: 'https://www.hola.com.tw/store-finder', kind: 'store-list' },
    ],
  },
  {
    key: 'test-rite',
    names: { en: 'Test Rite', tw: '特力屋' },
    kind: 'home-goods',
    links: [{ url: 'https://www.trplus.com.tw', kind: 'website' }],
  },
  {
    key: 'muji',
    names: { en: 'MUJI', tw: '無印良品' },
    kind: 'home-goods',
    links: [{ url: 'https://www.muji.tw', kind: 'website' }],
  },
  {
    key: 'daiso',
    names: { en: 'DAISO', tw: '大創百貨' },
    kind: 'home-goods',
    links: [
      { url: 'https://www.daiso.com.tw', kind: 'website' },
      { url: 'https://shop.daiso.com.tw', kind: 'online-shop' },
      { url: 'https://www.daiso.com.tw/Inside/Store', kind: 'store-list' },
    ],
  },
  {
    // Emergency supplies batch (addendum 4.8, owner answer Q40): a Taiwan
    // household and hardware chain (Tainan, founded 1994). EN name from its
    // own online shop, "Showba Online Shop"
    key: 'showba',
    names: { en: 'Showba', tw: '小北百貨' },
    kind: 'home-goods',
    links: [
      { url: 'https://www.showba.com.tw', kind: 'website' },
      { url: 'https://shop.showba.com.tw/v2/official', kind: 'online-shop' },
      {
        url: 'https://www.showba.com.tw/store_page?menuid=9',
        kind: 'store-list',
      },
    ],
  },
  {
    // Emergency supplies batch (Q40): Decathlon SA, France (the Mulliez
    // family). It sells sports and outdoor gear (decathlon.tw: "超過80種運動";
    // camping and hiking), so it has its own kind (owner review of #693)
    key: 'decathlon',
    names: { en: 'DECATHLON', tw: '迪卡儂' },
    kind: 'sports-outdoor',
    links: [{ url: 'https://www.decathlon.tw', kind: 'website' }],
  },
  {
    // Stationery and home tools batch (2026-12-24): a Taiwan hardware and
    // repair chain, 101 stores in 2026-12 (ctee 2026-12-06). EN name from the
    // footer of its site, "ZhenYu Hardware Co., Ltd."
    key: 'zhenyu',
    names: { en: 'ZhenYu Hardware', tw: '振宇五金' },
    kind: 'hardware',
    links: [
      { url: 'https://www.ald.com.tw', kind: 'website' },
      { url: 'https://shop.zhenyu.com.tw/tw', kind: 'online-shop' },
      { url: 'https://www.ald.com.tw/information/', kind: 'store-list' },
    ],
  },
  // Bookstores and stationery stores (owner review of #703, round 1,
  // 2026-12-24). Taiwan companies; shareholders not checked. Each URL was
  // opened by a script on 2026-12-24 (eslite.com shows a browser check page)
  {
    // 誠品生活 (2926). The brand writes its name in lower case
    key: 'eslite',
    names: { en: 'eslite', tw: '誠品' },
    kind: 'bookstore',
    links: [
      { url: 'https://www.eslitecorp.com', kind: 'website' },
      { url: 'https://www.eslite.com', kind: 'online-shop' },
    ],
  },
  {
    key: 'kingstone',
    names: { en: 'Kingstone', tw: '金石堂' },
    kind: 'bookstore',
    // The site is also its online shop. No store list page was found
    links: [{ url: 'https://www.kingstone.com.tw', kind: 'website' }],
  },
  {
    // A stationery chain, head office in Kaohsiung (its site)
    key: '9x9',
    names: { en: '9x9 Stationery', tw: '九乘九文具專家' },
    kind: 'bookstore',
    links: [
      { url: 'https://9x9stationery.com.tw', kind: 'website' },
      { url: 'https://www.9x9.tw', kind: 'online-shop' },
      { url: 'https://9x9stationery.com.tw/shops', kind: 'store-list' },
    ],
  },

  // Pet stores (owner review of #700, 2026-12-22). Taiwan companies. Each
  // URL was opened by a script on 2026-12-22.
  {
    // 萬達寵物 (6968), Taiwan; 統一 bought about 10% in 2025-07
    key: 'petpark',
    names: { en: 'PetPark', tw: '寵物公園' },
    kind: 'pet',
    links: [
      { url: 'https://www.wonderpet.asia', kind: 'website' },
      { url: 'https://shop.petpark.com.tw', kind: 'online-shop' },
      {
        url: 'https://www.wonderpet.asia/store_locations/',
        kind: 'store-list',
      },
    ],
  },
  {
    // 東森 group, Taiwan. No EN name on its site, so EN is the TW name
    key: 'etpet',
    names: { en: '東森寵物', tw: '東森寵物' },
    kind: 'pet',
    links: [
      { url: 'https://www.etipets.com', kind: 'website' },
      { url: 'https://www.etipets.com/store', kind: 'store-list' },
    ],
  },
  {
    // A Taiwan pet food brand; its site is also its online shop. Its
    // "store" page lists partner shops, not its own stores, so no store list
    key: 'dogcatstar',
    names: { en: 'DogCatStar', tw: '汪喵星球' },
    kind: 'pet',
    links: [{ url: 'https://www.dogcatstar.com', kind: 'website' }],
  },
  {
    // 寵物主義國際有限公司, New Taipei (its own 商店簡介 page). An online
    // shop since 2002; its site is the shop. The site lists no stores and
    // writes no EN name (owner review of #700, round 3)
    key: 'petism',
    names: { en: '寵物主義', tw: '寵物主義' },
    kind: 'pet',
    links: [{ url: 'https://www.petism.com', kind: 'website' }],
  },

  // Baby and mother stores (owner review of #700, 2026-12-22)
  {
    // 麗嬰房 (2911), Taiwan. Its site refuses a script (HTTP 403); the
    // address is from search results of its own pages
    key: 'les-enphants',
    names: { en: 'Les Enphants', tw: '麗嬰房' },
    kind: 'baby',
    links: [{ url: 'https://www.lesenphants.com.tw', kind: 'website' }],
  },
  {
    // A southern Taiwan chain (Kaohsiung, Tainan, Chiayi). No EN name on
    // its site, so EN is the TW name
    key: '126baby',
    names: { en: '宜兒樂', tw: '宜兒樂' },
    kind: 'baby',
    links: [
      { url: 'https://www.126baby.com.tw', kind: 'website' },
      { url: 'https://www.126baby.com.tw/contact/', kind: 'store-list' },
    ],
  },

  // Bakeries (design 6.5)
  {
    key: 'sunmerry',
    names: { en: 'SUNMERRY', tw: '聖瑪莉' },
    kind: 'bakery',
    links: [
      { url: 'https://www.sunmerry.com.tw', kind: 'website' },
      {
        url: 'https://www.sunmerry.com.tw/zh-TW/pages/locations',
        kind: 'store-list',
      },
    ],
  },
  {
    key: 'wupaochun',
    names: { en: 'WUPAOCHUN', tw: '吳寶春麥方店' },
    kind: 'bakery',
    links: [
      { url: 'https://www.wupaochun.com', kind: 'website' },
      { url: 'https://www.wupaochun.com/pages/e-shop', kind: 'online-shop' },
      {
        url: 'https://www.wupaochun.com/pages/retail-store',
        kind: 'store-list',
      },
    ],
  },
  {
    key: 'yannick',
    names: { en: 'Yannick', tw: '亞尼克' },
    kind: 'bakery',
    links: [
      { url: 'https://www.yannick.com.tw', kind: 'website' },
      { url: 'https://www.yannick.com.tw/shop', kind: 'online-shop' },
      { url: 'https://www.yannick.com.tw/store', kind: 'store-list' },
    ],
  },
  {
    // The site's own Latin name is IJYSHENG
    key: 'ijysheng',
    names: { en: 'IJYSHENG', tw: '一之軒' },
    kind: 'bakery',
    links: [
      { url: 'https://www.ijysheng.com', kind: 'website' },
      { url: 'https://www.ijysheng.com/pages/store', kind: 'store-list' },
    ],
  },
  {
    // Not yamazaki.com.tw: that is another company (home goods)
    key: 'yamazaki',
    names: { en: 'Yamazaki', tw: '山崎麵包' },
    kind: 'bakery',
    links: [{ url: 'https://www.yamazaki-bc.com.tw', kind: 'website' }],
  },
  {
    key: 'mr-mark',
    names: { en: 'Mr. Mark', tw: '馬可先生' },
    kind: 'bakery',
    links: [
      { url: 'https://www.mrmark.com.tw', kind: 'website' },
      { url: 'https://www.minimark.com.tw', kind: 'online-shop' },
      {
        url: 'https://www.mrmark.com.tw/index.php/contact/store',
        kind: 'store-list',
      },
    ],
  },
  {
    key: 'mister-donut',
    names: { en: 'Mister Donut', tw: '統一多拿滋' },
    kind: 'bakery',
    links: [
      { url: 'https://www.misterdonut.com.tw', kind: 'website' },
      {
        // /List/門市情報-220
        url: 'https://www.misterdonut.com.tw/List/%E9%96%80%E5%B8%82%E6%83%85%E5%A0%B1-220',
        kind: 'store-list',
      },
    ],
  },
  {
    key: 'donutes',
    names: { en: 'Donutes', tw: '多那之' },
    kind: 'bakery',
    links: [{ url: 'https://www.donutes.com.tw/donutes/tw', kind: 'website' }],
  },
  {
    // EN name and site from the owner (2026-12-12). The site calls the shop
    // 樂田麵包屋; the template keeps the owner's 樂田麵包.
    key: 'letian',
    names: { en: 'GAKUDEN Bakery', tw: '樂田麵包' },
    kind: 'bakery',
    links: [{ url: 'https://gakuden.oddle.me', kind: 'online-shop' }],
  },
  {
    // 起士公爵有限公司, Tainan. The shop site writes "Cheese Duke"
    key: 'duke-cheese',
    names: { en: 'Cheese Duke', tw: '起士公爵' },
    kind: 'bakery',
    links: [
      { url: 'https://www.cheeseduke.com.tw', kind: 'website' },
      { url: 'https://shop.cheeseduke.com.tw', kind: 'online-shop' },
    ],
  },
  {
    key: '85c',
    names: { en: '85°C', tw: '85度C' },
    kind: 'bakery',
    links: [
      { url: 'https://www.85cafe.com', kind: 'website' },
      { url: 'https://www.85cafe.com/stores.php', kind: 'store-list' },
    ],
  },

  // Food makers with their own shops
  {
    key: 'i-mei',
    names: { en: 'I-Mei', tw: '義美' },
    kind: 'food-maker',
    links: [
      { url: 'https://www.imeifoods.com.tw', kind: 'website' },
      {
        url: 'https://www.imeifoods.com.tw/Page/A60A76C64DD0CFFF',
        kind: 'store-list',
      },
    ],
  },
  {
    key: 'hsin-tung-yang',
    names: { en: 'Hsin Tung Yang', tw: '新東陽' },
    kind: 'food-maker',
    links: [
      { url: 'https://www.hty.com.tw', kind: 'website' },
      { url: 'https://shopping.hty.com.tw', kind: 'online-shop' },
      { url: 'https://www.hty.com.tw/store.php', kind: 'store-list' },
    ],
  },
  {
    key: 'kuo-yuan-ye',
    names: { en: 'Kuo Yuan Ye', tw: '郭元益' },
    kind: 'food-maker',
    links: [{ url: 'https://www.kuos.com', kind: 'website' }],
  },
  {
    key: 'black-bridge',
    names: { en: 'Black Bridge', tw: '黑橋牌' },
    kind: 'food-maker',
    links: [
      { url: 'https://www.blackbridge.com.tw', kind: 'website' },
      {
        url: 'https://www.blackbridge.com.tw/pages/location',
        kind: 'store-list',
      },
    ],
  },

  // Online shops
  {
    key: 'momo',
    names: { en: 'momo', tw: 'momo購物網' },
    kind: 'online',
    links: [{ url: 'https://www.momoshop.com.tw', kind: 'online-shop' }],
  },
  {
    key: 'pchome',
    names: { en: 'PChome 24h', tw: 'PChome 24h購物' },
    kind: 'online',
    links: [{ url: 'https://24h.pchome.com.tw', kind: 'online-shop' }],
  },
  {
    key: 'yahoo-shopping',
    names: { en: 'Yahoo Shopping', tw: 'Yahoo購物中心' },
    kind: 'online',
    links: [{ url: 'https://tw.buy.yahoo.com', kind: 'online-shop' }],
  },
  {
    key: 'coupang',
    names: { en: 'Coupang', tw: '酷澎' },
    kind: 'online',
    links: [{ url: 'https://www.tw.coupang.com', kind: 'online-shop' }],
  },
]
