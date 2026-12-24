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
    interface = interface.replace("nav.hidden=true;", """el('homePanel').parentNode.insertBefore(selector,el('homePanel'));
  var bar=nav.parentNode;
  document.body.appendChild(bar);
  bar.id='pixaIPadNav';
  bar.style.setProperty('position','fixed','important');
  bar.style.setProperty('top','auto','important');
  bar.style.setProperty('bottom','0','important');
  nav.hidden=true;""")
    interface = interface.replace("var gridHost=node('div','',parent), controller=null;", "var gridHost=node('div','',parent), dispose=null;")
    interface = interface.replace("if(controller)controller.abort();", "if(dispose)dispose();")
    interface = interface.replace("controller=new AbortController();", "")
    interface = interface.replace("remoteList(grid,Object.assign({},collection,filters),{expanded:true,vertical:true,signal:controller.signal});",
                                  "dispose=remoteList(grid,Object.assign({},collection,filters),{expanded:true,vertical:true});")
    interface = interface.replace("var buffer=[], target=30;", "var buffer=[], target=30, activated=false;")
    interface = interface.replace("if(busy||done||!rail.isConnected", "if(!activated||busy||done||!rail.isConnected")
    interface = interface.replace("    lazy(rail,load);", "    lazy(rail,function(){activated=true;load();});",1)
    interface = interface.replace("baselineScroll=window.scrollY;load();", "activated=true;baselineScroll=window.scrollY;load();")
    interface = interface.replace("addEventListener('scroll',nextGrid,{passive:true,signal:options.signal});",
                                  "addEventListener('scroll',nextGrid,{passive:true});")
    interface = interface.replace("lazy(rail,function(){activated=true;baselineScroll=window.scrollY;load();});\n      return;",
                                  "lazy(rail,function(){activated=true;baselineScroll=window.scrollY;load();});\n      return function(){removeEventListener('scroll',nextGrid);};")
    interface = interface.replace("var seeds=pixaMacTaste.seeds(pixaExperience.profile(),kinds(),Date.now(),8)",
                                  "var seeds=pixaIPad.snapshot('seeds:'+dashboardMode,function(){return pixaMacTaste.seeds(pixaExperience.profile(),kinds(),Date.now(),6);})")
    interface = interface.replace("var taste=pixaExperience.profile();", "var taste=pixaIPad.publishedTaste();")
    start = interface.index("    var policy=pixaPolicy(), known=pixaLanguageCache();")
    end = interface.index("    homeSignature=equivalent;", start)
    interface = interface[:start] + """    var equivalent=JSON.stringify([dashboardMode,!!tmdbKey(),pixaSettings(),pixaIPad.period]);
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
    html = html.replace("Dynamic Personalisation & Experience · Build 7", "iPad Personalised Discovery Edition · Build 2")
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
