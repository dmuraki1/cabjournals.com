// The phone's background engine on Android (QuickJS) has no Intl and no time zones. The forecast code only needs
// "what is the local date and hour at the spot", so this stands in with the spot's UTC offset from the weather model.
// iOS runs JavaScriptCore, which has real Intl, so none of this is installed there.
var TZOFF={}; // time zone name -> seconds east of UTC
if(typeof Intl==="undefined"||typeof Intl.DateTimeFormat!=="function"){
  (function(){
    var p2=function(n){return (n<10?"0":"")+n};
    var shifted=function(d,tz){var off=tz&&TZOFF[tz]!=null?TZOFF[tz]:-new Date(+d).getTimezoneOffset()*60;return new Date(+d+off*1000)};
    var parts=function(d,tz){var s=shifted(d,tz);return {year:String(s.getUTCFullYear()),month:p2(s.getUTCMonth()+1),day:p2(s.getUTCDate()),hour:p2(s.getUTCHours()),minute:p2(s.getUTCMinutes())}};
    var G=typeof globalThis!=="undefined"?globalThis:this;
    G.Intl={DateTimeFormat:function(loc,o){var tz=o&&o.timeZone;return {formatToParts:function(d){var p=parts(d||new Date(),tz);
      return ["year","month","day","hour","minute"].map(function(t){return {type:t,value:p[t]}})},
      format:function(d){var p=parts(d||new Date(),tz);return p.year+"-"+p.month+"-"+p.day}}}};
    Date.prototype.toLocaleDateString=function(loc,o){var p=parts(this,o&&o.timeZone);return p.year+"-"+p.month+"-"+p.day};
  })();
}
