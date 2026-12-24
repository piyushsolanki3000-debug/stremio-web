"""Adapt the verified discovery runtime inside the iPad package only."""
import itertools
import re
from pathlib import Path


def legacy_css(css):
    def expand(match):
        selector = match[1]
        groups = re.findall(r":is\(([^()]*)\)", selector)
        template = re.sub(r":is\([^()]*\)", "{}", selector)
        alternatives = itertools.product(*(group.split(",") for group in groups))
        return ",".join(template.format(*items) for items in alternatives) + "{"
    # Individual selectors are expanded separately so comma lists stay valid.
    return re.sub(r"([^{};]+)\{", lambda match:
        expand(match) if ":is(" in match[1] and not match[1].lstrip().startswith("@") else match[0], css)


def adapt(html):
    interface = Path("mac-interface.js").read_text()
    interface = interface.replace("var nav=el('discoverNav'), selector=node('div','',nav.parentNode)", "var nav=el('discoverNav'), selector=node('div','',el('homePanel').parentNode)")
    interface = interface.replace("nav.hidden=true;", """var brand=el('brandHome'), heading=brand.parentNode;
  heading.parentNode.classList.add('pixaIPadHomeHeader');
  heading.parentNode.appendChild(selector);
  var bar=nav.parentNode;
  document.body.appendChild(bar);
  bar.id='pixaIPadNav';
  bar.style.setProperty('position','fixed','important');
  bar.style.setProperty('top','auto','important');
  bar.style.setProperty('bottom','0','important');
  nav.hidden=true;""")
    start = interface.index("  function smartFilters(")
    end = interface.index("  function catalogueRow(", start)
    interface = interface[:start] + interface[end:]
    interface = interface.replace("    if(collection.smart){smartFilters(collection);return;}\n", "")
    start = interface.index("    var filters=piRail(root,'Smart Filters');")
    end = interface.index("  function curatedShelves(", start)
    interface = interface[:start] + "  }\n" + interface[end:]
    interface = interface.replace("var buffer=[], target=30;", "var buffer=[], target=30, activated=false, emptyPages=0;")
    interface = interface.replace("if(busy||done||!rail.isConnected", "if(!activated||busy||done||!rail.isConnected")
    interface = interface.replace("    lazy(rail,load);", "    lazy(rail,function(){activated=true;load();});", 1)
    interface = interface.replace("          cards.forEach(function(title){", "          var countBefore=Object.keys(seen).length;\n          cards.forEach(function(title){", 1)
    interface = interface.replace("          else if(rail.scrollWidth-rail.scrollLeft-rail.clientWidth<150)",
        """          else if(Object.keys(seen).length===countBefore&&++emptyPages>=2){
            retry.textContent='Continue browsing';retry.hidden=false;
            status.textContent='No matching titles on the last pages.';
            emptyPages=0;
          }else if(rail.scrollWidth-rail.scrollLeft-rail.clientWidth<150)""")
    interface = interface.replace("logo.src=tmdbImage(entry.logo,'w154');", "pixaIPad.artwork(logo,tmdbImage(entry.logo,'w154'));")
    interface = interface.replace("image.src=tmdbImage(row.backdrop_path,'w780');", "pixaIPad.artwork(image,tmdbImage(row.backdrop_path,'w300'));")
    interface = interface.replace("artwork.src=tmdbImage(path,'w780');", "pixaIPad.artwork(artwork,tmdbImage(path,'w300'));")
    interface = interface.replace("var seeds=pixaMacTaste.seeds(pixaExperience.profile(),kinds(),Date.now(),8)",
                                  "var seeds=pixaIPad.snapshot('seeds:'+dashboardMode,function(){return pixaMacTaste.seeds(pixaExperience.profile(),kinds(),Date.now(),6);})")
    interface = interface.replace("var taste=pixaExperience.profile();", "var taste=pixaIPad.publishedTaste();")
    start = interface.index("    var policy=pixaPolicy(), known=pixaLanguageCache();")
    end = interface.index("    homeSignature=equivalent;", start)
    interface = interface[:start] + """    var equivalent=JSON.stringify([dashboardMode,!!tmdbKey(),pixaIPad.homePolicy(),pixaIPad.period]);
    if(equivalent===homeSignature&&content.children.length){
      pixaIPad.refreshHistory();
      return;
    }
""" + interface[end:]
    interface = interface.replace("watchedShelf(root,'Watch History',dashboardMode==='all'?null:dashboardMode==='movie'?'movie':'series');",
        "pixaIPad.attachHistory(root,function(holder){watchedShelf(holder,'Watch History',dashboardMode==='all'?null:dashboardMode==='movie'?'movie':'series');});")
    interface = interface.replace("var selection=pixaIntelligent.picks(rows.movie,rows.tv,Date.now());",
        "var selection=pixaIPad.snapshot('picks:'+dashboardMode,function(){return pixaIntelligent.picks(rows.movie,rows.tv,Date.now());});")
    interface = interface.replace("          cards.forEach(function(title){", """          if(collection.recommend){
            cards=pixaIPad.snapshot('rank:'+url,function(){return cards;});
          }
          cards.forEach(function(title){""",1)
    interface = interface.replace("    remoteList(rail,collection,{expanded:false});\n  }\n  function provider",
        "    remoteList(rail,collection,{expanded:false,keepEmpty:el('pixaMacDestination').contains(root)});\n  }\n  function provider")
    interface = interface.replace("!options.expanded)rail.parentNode.hidden=true", "!options.expanded&&!options.keepEmpty)rail.parentNode.hidden=true")
    experience = Path("mac-experience.js").read_text().replace("putPref('piMacTasteMetadata',metadata);",
        "try{localStorage.setItem('piIPadTasteMetadata',JSON.stringify(metadata));}catch(error){}")
    experience = experience.replace("pref('piMacTasteMetadata',{})||{}", "pixaIPad.read('piIPadTasteMetadata',{})")
    experience = experience.replace("active<2", "active<1").replace("ids.length>5000", "ids.length>900").replace("slice(5000)", "slice(900)")
    experience = experience.replace("if(!el('homePanel').hidden&&!window.scrollY&&Date.now()-lastHomeRefresh>30000){lastHomeRefresh=Date.now();buildHome();}", "")
    library = Path("mac-library.js").read_text().replace("  applyMode();piRenderLibraryExtras();",
        "  pixaIPad.librarySearch(piLibraryHeader,dashboard,calendar,function(){return tab;},applyMode);\n  applyMode();piRenderLibraryExtras();")
    html = html.replace("Dynamic Personalisation & Experience · Build 7", "iPad UI and Performance Refinement · Build 3")
    html = html.replace("piArtActive<4", "piArtActive<2")
    html = html.replace("function deferArtwork(im,url){", "function deferArtwork(im,url){if(piPoster(url)){pixaIPad.lazyArtwork(im,url);return;}")

    html = html.replace("label.hidden=true;piRememberPoster(id,url);complete();",
        "label.hidden=true;piRememberPoster(id,url);complete();pixaIPad.track(image);")
    html = html.replace("image.src=src;\n      });", "image.src=src;image.pixaArtURL=url;\n      });", 1)
    html = html.replace("show(stored.url);", "pixaIPad.artwork(im,stored.url);finished=true;")
    html = html.replace("var probe=new Image();probe.onload=function(){try{localStorage.setItem(key,JSON.stringify({day:artDay,url:u}))}catch(e){}if(!finished)show(u)};probe.src=u",
        "try{localStorage.setItem(key,JSON.stringify({day:artDay,url:u}))}catch(e){}if(!finished){finished=true;clearTimeout(timer);pixaIPad.artwork(im,u);}")
    html = html.replace("if(paths.length>60)", "if(paths.length>120)")
    html = html.replace("try{localStorage.setItem('piCollectionPagesV1',JSON.stringify(piCollectionCache));}catch(failure){}",
        "pixaIPad.persistCatalogue(piCollectionCache);")
    js = "\n".join(Path(name).read_text() for name in ("ipad-experience.js","ipad-search-transport.js","intelligent-discovery.js","mac-taste.js"))
    js += "\n"+experience+"\n"+interface+"\n"+library
    html = html.replace("var saved=piProfile;",js+"\nvar saved=piProfile;",1)
    css = legacy_css(Path("mac-interface.css").read_text())+Path("ipad-experience.css").read_text()
    return html.replace("</head>","<style>"+css+"</style></head>")


def update_baseline_test(path):
    """Keep the pre-port fixture's data, playback and subtitle regressions."""
    text = path.read_text()
    start = text.index("      await page.evaluate(()=>{\n        piTest.showPage('discover');")
    end = text.index("      await page.evaluate(()=>{piTest.showPage('libPanel')",start)
    text = text[:start] + text[end:]
    start = text.index("    const baseline=process.env.PI_SEARCH_BASELINE")
    end = text.index("    assert.deepEqual(legacy,[]);",start)
    text = text[:start] + """    await page.locator('#homeSearchToggle').evaluate(button=>button.click());
    await page.locator('#homeSearch').fill('fixture');
    await page.waitForFunction(()=>document.querySelectorAll('#homeSearchResults .pixaSearchRail .piArtFrame').length===24);
    assert.equal(await page.locator('#homeSearchResults .piSearchPerson').count(),8);
""" + text[end:]
    path.write_text(text)
