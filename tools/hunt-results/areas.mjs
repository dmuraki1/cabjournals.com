// Every area that reports on CDFW's statewide waterfowl hunt results sheet: state wildlife areas plus the
// federal refuges whose hunts the state runs. `match` lists the spellings the sheet has used over the years.
// `ask` lists what a hunter might type. Groups let "upper butte" or "sac complex" answer for several units.
export const AREAS=[
  {id:"ash-creek",name:"Ash Creek",match:["ASH CREEK"]},
  {id:"butte-valley",name:"Butte Valley",match:["BUTTE VALLEY"]},
  {id:"china-island",name:"China Island (North Grasslands)",match:["CHINA ISLAND"],ask:["china island"]},
  {id:"colusa",name:"Colusa refuge",match:["COLUSA"],ask:["colusa"]},
  {id:"delevan",name:"Delevan refuge",match:["DELEVAN"],ask:["delevan","delavan"]},
  {id:"freitas-north",name:"Freitas North",match:["FREITAS NORTH"]},
  {id:"freitas-south",name:"Freitas South",match:["FREITAS SOUTH"]},
  {id:"gadwall",name:"Gadwall Unit (North Grasslands)",match:["GADWALL"],ask:["gadwall unit"]},
  {id:"goodyear-slough",name:"Goodyear Slough",match:["GOODYEAR SLOUGH"],ask:["goodyear slough","goodyear"]},
  {id:"gray-lodge",name:"Gray Lodge",match:["GRAY LODGE"],ask:["gray lodge","grey lodge","graylodge","the lodge"]},
  {id:"grizzly-island",name:"Grizzly Island",match:["GRIZZLY ISLAND"],ask:["grizzly island","grizzly"]},
  {id:"honey-lake-dakin",name:"Honey Lake, Dakin Unit",match:["HONEY LAKE DAKIN"],ask:["honey lake dakin","dakin"]},
  {id:"honey-lake-fleming",name:"Honey Lake, Fleming Unit",match:["HONEY LAKE FLEMING"],ask:["honey lake fleming","fleming"]},
  {id:"howard-slough",name:"Howard Slough (Upper Butte Basin)",match:["HOWARD SLOUGH"],ask:["howard slough","howard"]},
  {id:"island-slough",name:"Island Slough",match:["ISLAND SLOUGH"]},
  {id:"joice-island",name:"Joice Island",match:["JOICE ISLAND"],ask:["joice island","joice","joyce island"]},
  {id:"kern",name:"Kern refuge",match:["KERN"],ask:["kern"]},
  {id:"kesterson",name:"Kesterson",match:["KESTERSON"]},
  {id:"little-dry-creek",name:"Little Dry Creek (Upper Butte Basin)",match:["LITTLE DRY CK","LITTLE DRY CREEK"],ask:["little dry creek","little dry","ldc"]},
  {id:"llano-seco",name:"Llano Seco (Upper Butte Basin)",match:["LLANO SECO"],ask:["llano seco","llano"]},
  {id:"los-banos",name:"Los Banos",match:["LOS BANOS"]},
  {id:"mendota",name:"Mendota",match:["MENDOTA"]},
  {id:"merced",name:"Merced refuge",match:["MERCED"],ask:["merced"]},
  {id:"sacramento",name:"Sacramento refuge",match:["SACRAMENTO"],ask:["sacramento","sac refuge","sac nwr","sac"]},
  {id:"salt-slough",name:"Salt Slough (North Grasslands)",match:["SALT SLOUGH"]},
  {id:"sonny-bono",name:"Sonny Bono Salton Sea refuge",match:["SALTON SEA SONNY BONO","SONNY BONO SALTON SEA","SONNY BONO"],ask:["sonny bono","salton sea","hazard unit"]},
  {id:"san-jacinto",name:"San Jacinto",match:["SAN JACINTO"]},
  {id:"san-luis",name:"San Luis refuge",match:["SAN LUIS"],ask:["san luis"]},
  {id:"shasta-valley",name:"Shasta Valley",match:["SHASTA VALLEY"]},
  {id:"sutter",name:"Sutter refuge",match:["SUTTER"],ask:["sutter"]},
  {id:"volta",name:"Volta",match:["VOLTA"]},
  {id:"west-bear-creek",name:"West Bear Creek",match:["WEST BEAR CREEK"],ask:["west bear creek","west bear","bear creek"]},
  {id:"west-family",name:"West Family Junior Unit",match:["WEST FAMILY JUNIOR UNIT"],ask:["west family"]},
  {id:"willow-creek",name:"Willow Creek",match:["WILLOW CREEK"]},
  {id:"wister",name:"Wister",match:["WISTER"]},
  {id:"yolo",name:"Yolo Bypass",match:["YOLO"],ask:["yolo bypass","yolo","the bypass","vic fazio"]},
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
