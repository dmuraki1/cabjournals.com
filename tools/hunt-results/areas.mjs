// Every area that reports on CDFW's statewide waterfowl hunt results sheet: state wildlife areas plus the
// federal refuges whose hunts the state runs. `match` lists the spellings the sheet has used over the years.
// `at` is the area's rough position (public land, good to a few miles), used only to sort by distance from the
// user's spot on their own phone. `ask` lists what a hunter might type. Groups let "upper butte" or "sac complex" answer for several units.
export const AREAS=[
  {id:"ash-creek",at:[41.16,-121.07],name:"Ash Creek",match:["ASH CREEK"]},
  {id:"butte-valley",at:[41.85,-121.97],name:"Butte Valley",match:["BUTTE VALLEY"]},
  {id:"china-island",at:[37.33,-120.97],name:"China Island (North Grasslands)",match:["CHINA ISLAND"],ask:["china island"]},
  {id:"colusa",at:[39.18,-122.05],name:"Colusa refuge",match:["COLUSA"],ask:["colusa"]},
  {id:"delevan",at:[39.32,-122.1],name:"Delevan refuge",match:["DELEVAN"],ask:["delevan","delavan"]},
  {id:"freitas-north",at:[37.27,-120.87],name:"Freitas North",match:["FREITAS NORTH"]},
  {id:"freitas-south",at:[37.23,-120.85],name:"Freitas South",match:["FREITAS SOUTH"]},
  {id:"gadwall",at:[37.05,-120.78],name:"Gadwall Unit (North Grasslands)",match:["GADWALL"],ask:["gadwall unit"]},
  {id:"goodyear-slough",at:[38.12,-122.1],name:"Goodyear Slough",match:["GOODYEAR SLOUGH"],ask:["goodyear slough","goodyear"]},
  {id:"gray-lodge",at:[39.33,-121.83],name:"Gray Lodge",match:["GRAY LODGE"],ask:["gray lodge","grey lodge","graylodge","the lodge"]},
  {id:"grizzly-island",at:[38.15,-121.97],name:"Grizzly Island",match:["GRIZZLY ISLAND"],ask:["grizzly island","grizzly"]},
  {id:"honey-lake-dakin",at:[40.3,-120.33],name:"Honey Lake, Dakin Unit",match:["HONEY LAKE DAKIN"],ask:["honey lake dakin","dakin"]},
  {id:"honey-lake-fleming",at:[40.33,-120.28],name:"Honey Lake, Fleming Unit",match:["HONEY LAKE FLEMING"],ask:["honey lake fleming","fleming"]},
  {id:"howard-slough",at:[39.47,-121.93],name:"Howard Slough (Upper Butte Basin)",match:["HOWARD SLOUGH"],ask:["howard slough","howard"]},
  {id:"island-slough",at:[38.2,-121.95],name:"Island Slough",match:["ISLAND SLOUGH"]},
  {id:"joice-island",at:[38.17,-122.03],name:"Joice Island",match:["JOICE ISLAND"],ask:["joice island","joice","joyce island"]},
  {id:"kern",at:[35.75,-119.6],name:"Kern refuge",match:["KERN"],ask:["kern"]},
  {id:"kesterson",at:[37.25,-120.9],name:"Kesterson",match:["KESTERSON"]},
  {id:"little-dry-creek",at:[39.45,-121.87],name:"Little Dry Creek (Upper Butte Basin)",match:["LITTLE DRY CK","LITTLE DRY CREEK"],ask:["little dry creek","little dry","ldc"]},
  {id:"llano-seco",at:[39.59,-121.93],name:"Llano Seco (Upper Butte Basin)",match:["LLANO SECO"],ask:["llano seco","llano"]},
  {id:"los-banos",at:[37.1,-120.82],name:"Los Banos",match:["LOS BANOS"]},
  {id:"mendota",at:[36.7,-120.35],name:"Mendota",match:["MENDOTA"]},
  {id:"merced",at:[37.18,-120.63],name:"Merced refuge",match:["MERCED"],ask:["merced"]},
  {id:"sacramento",at:[39.43,-122.17],name:"Sacramento refuge",match:["SACRAMENTO"],ask:["sacramento","sac refuge","sac nwr","sac"]},
  {id:"salt-slough",at:[37.15,-120.83],name:"Salt Slough (North Grasslands)",match:["SALT SLOUGH"]},
  {id:"sonny-bono",at:[33.18,-115.62],name:"Sonny Bono Salton Sea refuge",match:["SALTON SEA SONNY BONO","SONNY BONO SALTON SEA","SONNY BONO"],ask:["sonny bono","salton sea","hazard unit"]},
  {id:"san-jacinto",at:[33.87,-117.12],name:"San Jacinto",match:["SAN JACINTO"]},
  {id:"san-luis",at:[37.2,-120.8],name:"San Luis refuge",match:["SAN LUIS"],ask:["san luis"]},
  {id:"shasta-valley",at:[41.72,-122.43],name:"Shasta Valley",match:["SHASTA VALLEY"]},
  {id:"sutter",at:[39.07,-121.75],name:"Sutter refuge",match:["SUTTER"],ask:["sutter"]},
  {id:"volta",at:[37.1,-120.92],name:"Volta",match:["VOLTA"]},
  {id:"west-bear-creek",at:[37.25,-120.85],name:"West Bear Creek",match:["WEST BEAR CREEK"],ask:["west bear creek","west bear","bear creek"]},
  {id:"west-family",name:"West Family Junior Unit",match:["WEST FAMILY JUNIOR UNIT"],ask:["west family"]},
  {id:"willow-creek",at:[40.48,-120.65],name:"Willow Creek",match:["WILLOW CREEK"]},
  {id:"wister",at:[33.28,-115.58],name:"Wister",match:["WISTER"]},
  {id:"yolo",at:[38.55,-121.63],name:"Yolo Bypass",match:["YOLO"],ask:["yolo bypass","yolo","the bypass","vic fazio"]},
];
export const GROUPS=[
  {name:"Upper Butte Basin",ask:["upper butte basin","upper butte","ubb"],ids:["howard-slough","little-dry-creek","llano-seco"]},
  {name:"North Grasslands",ask:["north grasslands","n grasslands","grasslands"],ids:["china-island","gadwall","salt-slough"]},
  {name:"Sacramento refuge complex",ask:["sacramento complex","sac complex","sacramento refuge complex","sac refuges","sacramento refuges"],ids:["sacramento","delevan","colusa","sutter"]},
  {name:"Honey Lake",ask:["honey lake"],ids:["honey-lake-dakin","honey-lake-fleming"]},
  {name:"Freitas",ask:["freitas"],ids:["freitas-north","freitas-south"]},
];
const norm=s=>s.toUpperCase().replace(/\(.*?\)/g," ").replace(/[^A-Z ]+/g," ").replace(/\s+/g," ").trim();
const table=new Map(); for(const a of AREAS)for(const m of a.match)table.set(m,a.id);
export function areaId(sheetName){return table.get(norm(sheetName))||null}
