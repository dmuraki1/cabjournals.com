// Click-to-play YouTube embeds. Markup: <div class="yt" data-id="VIDEO_ID" data-title="Title"></div>
// Loads only a thumbnail until clicked, then the privacy-enhanced YouTube player. Never re-hosts video.
document.querySelectorAll(".yt[data-id]").forEach(el=>{
  const id=el.dataset.id, t=el.dataset.title||"Video";
  el.innerHTML=`<img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt="${t.replace(/"/g,"&quot;")}" loading="lazy"><button type="button" aria-label="Play: ${t.replace(/"/g,"&quot;")}">&#9654;</button>`;
  el.addEventListener("click",()=>{el.innerHTML=`<iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0" title="${t.replace(/"/g,"&quot;")}" allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`},{once:true});
});
