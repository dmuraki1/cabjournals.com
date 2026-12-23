// Turns the text of a CDFW "Waterfowl Hunt Results" PDF (pdftotext -layout) into rows. Pure: no files, no network.
// One row per area per shoot day: area name, date, hunters, ducks, geese, top two species.
const ROW=/^(.*?)\s*(\d{1,2})\/(\d{1,2})\s+(\d[\d,]*)\s+(\d[\d,]*)\s+(\d[\d,]*)\s+(\d[\d,]*)(.*)$/;
const num=s=>+String(s).replace(/,/g,"");

export function seasonOf(text,hint){ // "2026-2027", "2024-25", "2022-23 Season" -> 2026, 2024, 2022
  const m=/(20\d\d)\s*[-\/]\s*(?:20)?\d\d\b/.exec((hint||"")+"\n"+text.slice(0,600));
  return m?+m[1]:null;
}

export function parseResults(text,season){
  const rows=[], bad=[]; let last="", kind="";
  for(const raw of text.split(/\r?\n/)){
    const m=ROW.exec(raw);
    if(!m){ // page titles reset the section; special hunt days print their own heading under the title
      if(/Hunt Results|Season\s*$/i.test(raw))kind="";
      if(/Veteran/i.test(raw))kind="veteran"; else if(/Youth|Junior Hunt/i.test(raw)&&!/\d/.test(raw))kind="youth";
      continue}
    let name=m[1].trim().replace(/\s+/g," ");
    if(/#|AVERAGE|HUNTERS|DATE|Page/i.test(name))continue;
    if(name)last=name; else name=last; // 2019 to 2021 files print the area once, then leave it blank on its later days
    if(!name){bad.push(raw);continue}
    const mo=+m[2], day=+m[3], hunters=num(m[4]), ducks=num(m[5]), geese=num(m[6]), total=num(m[7]);
    if(mo<1||mo>12||day<1||day>31){bad.push(raw);continue}
    if(ducks+geese!==total){bad.push(raw);continue} // the sheet's own total is the check that the columns lined up
    const year=mo>=7?season:season+1;
    const sp=(m[8].match(/\b[A-Z]{4}\b/g)||[]).slice(0,2);
    rows.push({area:name,kind,date:`${year}-${String(mo).padStart(2,"0")}-${String(day).padStart(2,"0")}`,hunters,ducks,geese,sp});
  }
  return {rows,bad};
}
