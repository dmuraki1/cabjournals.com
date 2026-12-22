// node tests/ask-test.js : checks the answer engine against the real results file and the PDF reader on a sample.
const assert=require("assert"), path=require("path");
const {answer,findWhen}=require("../ask/ask-core.js"), live=require("../ask/hunt-results.json");
// The answers below are pinned to the sheet as it stood on Dec 13 2026, so later refreshes of the file do not change them.
const data={...live,through:"2026-12-13",rows:Object.fromEntries(Object.entries(live.rows).map(([k,v])=>[k,v.filter(r=>r[0]<="2026-12-13")]))};
const T="2026-12-21"; // a Monday
let n=0; const ok=(name,fn)=>{fn();n++;console.log("ok  "+name)};
const has=(q,re,today)=>{const a=answer(q,data,today||T);assert.ok(re.test(a),q+"\n -> "+a)};

ok("data file is sane",()=>{
  assert.ok(live.areas.length>=30);assert.ok(/^\d{4}-\d\d-\d\d$/.test(live.through)&&live.through>="2026-12-13");
  for(const a of live.areas){const rows=live.rows[a.id];assert.ok(rows&&rows.length,a.id);
    for(let i=0;i<rows.length;i++){const r=rows[i];assert.ok(/^\d{4}-\d\d-\d\d$/.test(r[0])&&r[1]>=0&&r[2]>=0&&r[3]>=0,a.id+" "+r);if(i)assert.ok(rows[i-1][0]<=r[0],"sorted "+a.id)}}
});
ok("known day matches the CDFW sheet (Yolo, Dec 12 2026: 188 hunters, 539 ducks, 4 geese)",()=>{
  const r=data.rows.yolo.find(x=>x[0]==="2026-12-12");assert.deepStrictEqual(r.slice(0,6),["2026-12-12",188,539,4,"NSHO","AGWT"]);
  has("What did Yolo shoot on 12/12?",/Yolo Bypass, Sat Dec 12: 2\.9 birds per hunter\. 188 hunters shot 539 ducks and 4 geese\. Top birds: shoveler, then green-winged teal/)});
ok("dates",()=>{
  const w=q=>findWhen(" "+q+" ",T,data);
  assert.strictEqual(w("last saturday").from,"2026-12-19");assert.strictEqual(w("on sat").from,"2026-12-19");
  assert.strictEqual(w("saturday before last").from,"2026-12-12");assert.strictEqual(w("yesterday").from,"2026-12-20");
  assert.strictEqual(w("december 12th").from,"2026-12-12");assert.strictEqual(w("dec 12, 2025").from,"2025-12-12");
  assert.strictEqual(w("1/15").from,"2026-01-15");assert.strictEqual(w("12/28").from,"2025-12-28"); // no year: most recent one that has happened
  assert.deepStrictEqual([w("last weekend").from,w("last weekend").to],["2026-12-19","2026-12-20"]);
  assert.strictEqual(w("monday").from,"2026-12-14"); // never today
  assert.strictEqual(w("last season").from,"2025-07-01");assert.strictEqual(w("2023-24").to,"2024-06-30");
  assert.strictEqual(findWhen(" this season ","2027-01-20",data).from,"2026-07-01");
});
ok("a day CDFW has not posted yet says so and gives the same weekday before",()=>has("what was the yolo shoot on last Saturday",/has not posted Sat Dec 19 yet[\s\S]*Saturday before[\s\S]*Sat Dec 12: 2\.9/));
ok("once posted, last Saturday answers straight",()=>has("what was the yolo shoot on last Saturday",/^Yolo Bypass, Sat Dec 12: 2\.9/,"2026-12-14"));
ok("a day in the future",()=>has("yolo 12/26/2026",/has not happened yet/));
ok("a non shoot day gives the closest days",()=>has("yolo 12/10",/no result on file for Thu Dec 10[\s\S]*Wed Dec 9[\s\S]*Sat Dec 12/));
ok("nicknames and misspellings",()=>{has("grey lodge 12/12",/^Gray Lodge, Sat Dec 12/);has("sac refuge 12/12",/^Sacramento refuge, Sat Dec 12/);has("LDC 12/12",/^Little Dry Creek/);has("the bypass 12/12",/^Yolo Bypass/);has("delavan 12/12",/^Delevan/)});
ok("two places compare",()=>has("delevan vs colusa december 12",/Delevan refuge, Sat Dec 12: 3\.7[\s\S]*Colusa refuge, Sat Dec 12: 4\.6/));
ok("a group answers for each unit and the total",()=>has("upper butte 12/12",/Howard Slough[\s\S]*Little Dry Creek[\s\S]*Llano Seco[\s\S]*Upper Butte Basin combined: 2\.8/));
ok("ranking",()=>{has("best refuge 12/12",/^Best shoots for Sat Dec 12[\s\S]*\n1\. .*birds per hunter/);has("worst shoots in november",/^Slowest shoots for November 2026/);
  const a=answer("best refuge 12/12",data,T).split("\n").filter(l=>/^\d\./.test(l)).map(l=>+/: ([\d.]+) birds/.exec(l)[1]);assert.ok(a.length===5&&a.every((v,i)=>!i||a[i-1]>=v))});
ok("season totals add up",()=>{const rs=data.rows["gray-lodge"].filter(r=>r[0]>="2026-07-01"&&!r[6]), h=rs.reduce((s,r)=>s+r[1],0), b=rs.reduce((s,r)=>s+r[2]+r[3],0);
  has("gray lodge this season",new RegExp("Gray Lodge, this season so far: "+(b/h).toFixed(1).replace(".","\\.")+" birds per hunter over "+rs.length+" shoot days"))});
ok("opening day, older season, before records",()=>{has("yolo opening day",/^Opening day\. Yolo Bypass, Sat Oct 24/);has("mendota 1/15/2025",/Mendota, Wed Jan 15, 2025: 2\.6/);has("yolo 10/1/2019",/records start/)});
ok("off topic and help",()=>{has("how do I cook a duck",/Name a place and a day/);has("which refuges do you cover",/\d+ California refuges[\s\S]*Yolo Bypass/);has("",/Try:/)});
ok("page text can not inject markup (answers are plain text of known fields)",()=>assert.ok(!/[<>]/.test(answer("<img src=x onerror=1> yolo 12/12",data,T))));

(async()=>{ // the PDF reader, on lines copied from the sheets
  const {parseResults,seasonOf}=await import("../tools/hunt-results/parse.mjs"), {areaId}=await import("../tools/hunt-results/areas.mjs");
  ok("PDF reader",()=>{
    const text=["   2026-2027 Waterfowl Hunt Results","  AREA NAME   DATE  HUNTERS  DUCKS GEESE WATERFOWL",
      "Yolo                              12/12         188     539      4      543       2.9       0.0         2.9 NSHO  AGWT",
      "Butte Valley                       12/9           0       0      0        0",
      "GRIZZLY ISLAND           1/23       1,170     1376        6       1382       3.4     0.0      3.4 NSHO       #NUM!",
      "Bad Row                            12/9           5       9      9        9       1.0",
      "        Veteran Hunt Days","Yolo                              2/6          10      20      1       21       2.1       0.0         2.1 AGWT"].join("\n");
    assert.strictEqual(seasonOf(text),2026);
    const {rows,bad}=parseResults(text,2026);
    assert.deepStrictEqual(rows[0],{area:"Yolo",kind:"",date:"2026-12-12",hunters:188,ducks:539,geese:4,sp:["NSHO","AGWT"]});
    assert.strictEqual(rows[1].hunters,0);assert.deepStrictEqual([rows[2].date,rows[2].hunters,rows[2].sp],["2027-01-23",1170,["NSHO"]]);
    assert.strictEqual(bad.length,1);assert.deepStrictEqual([rows[3].kind,rows[3].date],["veteran","2027-02-06"]);
    assert.strictEqual(areaId("LITTLE DRY CK. (UBB)"),"little-dry-creek");assert.strictEqual(areaId("China Island (N Grasslands)"),"china-island");
    assert.strictEqual(areaId("Honey Lake - Dakin"),"honey-lake-dakin");assert.strictEqual(areaId("Nowhere"),null)});
  console.log(n+" checks passed");
})().catch(e=>{console.error(e);process.exit(1)});
