"""Generate the PI native entry point and bundled shell from the stable sources."""
from pathlib import Path
import sys

output = Path(sys.argv[1])
shell = output / "Lite/index.html"
html = shell.read_text()
marker = "var saved=null;try{saved=localStorage.getItem('liteAuth')}catch(e){}"
assert html.count(marker) == 1
html = html.replace(marker, Path("pi/independence.js").read_text() + "\n" + Path("pi/cloud.js").read_text() + "\n" + Path("pi/presentation.js").read_text() + "\n" + Path("pi/subtitles.js").read_text() + "\n" + Path("pi/collections.js").read_text() + "\nvar saved=piProfile;")
owner = "nativeOwner=localStorage.getItem('liteNativeOwner')||''"
assert html.count(owner) == 1
html = html.replace(owner, "nativeOwner=piProfile")
html = html.replace('Native iPad edition', 'Project Independence · Build 7')
html = html.replace('<h1>Stremio Lite</h1>', '<h1>Stremio Lite PI</h1>')
html = html.replace("else alert('No IMDb identifier available');", "else piOriginalDetail(piTitle(title,kind));", 1)
html = html.replace('Clear this saved playback position in Stremio?', 'Clear this saved playback position?')
html = html.replace("tile.setAttribute('data-name',m.name||'');", "tile.setAttribute('data-pi-id',m._id);tile.setAttribute('data-name',m.name||'');", 1)
html = html.replace("node('p',list.length+' library records received',out);", "")
html = html.replace("Sync progress to Stremio", "Save progress now").replace("Auto-sync progress to Stremio", "Automatically save progress")
html = html.replace("'IMDb rating unavailable',body);ratings.className", "meta.tmdbRating!=null?'TMDB '+Number(meta.tmdbRating).toFixed(1)+'/10':'Rating unavailable',body);ratings.className",1)
recommendation_start = html.index("  function recommendations(traktRows){")
recommendation_end = html.index("  else recommendations([]);", recommendation_start) + len("  else recommendations([]);")
html = html[:recommendation_start] + "  piDiscoverRecommendations();" + html[recommendation_end:]
catalog_start = html.index("function browseTmdbRows(")
catalog_end = html.index("el('serviceBrowse').onclick",catalog_start)
catalog = html[catalog_start:catalog_end]
catalog = catalog.replace("  root.textContent='';", """  if(root.piPagination)root.piPagination.disconnect();
  root.textContent='';""",1)
catalog = catalog.replace("    more.disabled=true;", "    if(more.disabled||!current()||liteNativeIsolating())return;\n    more.disabled=true;",1)
catalog = catalog.replace("  more.onclick=loadPage;", """  more.onclick=loadPage;
  if(window.IntersectionObserver){
    root.piPagination=new IntersectionObserver(function(entries){
      if(entries[0].isIntersecting&&!more.hidden&&more.textContent!=='Retry')loadPage();
    },{rootMargin:'180px'});
    root.piPagination.observe(more);
  }""",1)
catalog_art_start=catalog.index("        var im=node('img','',card), url=")
catalog_art_end=catalog.index("        if(dateField)",catalog_art_start)
catalog=catalog[:catalog_art_start]+"""        var im=node('img','',card), url=tmdbImage(title.poster_path,'w342');
        im.alt=title.title||title.name||'';
        card.setAttribute('aria-label',im.alt||'View title');
        card.classList.add('piSharedTile');
        var fallback=node('span',im.alt,card);fallback.className='piTileFallback';
        piPosterImage({id:'tmdb:'+kind+':'+title.id,type:kind==='tv'?'series':'movie',poster:url},im,fallback);
"""+catalog[catalog_art_end:]
html=html[:catalog_start]+catalog+html[catalog_end:]
html = html.replace("choice('subtitleSelect','External track');","choice('subtitleSelect','External — OpenSubtitles / add-ons');",1)
# The legacy title callback inserts membership *after* renderMeta. Replace that
# path itself so every resolved movie/series uses the PI action component.
membership_start=html.index("membership.insertAdjacentHTML('afterbegin','<svg")
membership_end=html.index("extraMeta(m,meta,d);",membership_start)
html=html[:membership_start]+"piDecorateDetail(m,meta,preview);"+html[membership_end:]
library_start=html.index("el('library').onclick=function(){")
library_end=html.index("var homeSearchTimer",library_start)
library=html[library_start:library_end]
library=library.replace("renderContinue();liteBootDone();var out=el('libraryresults');out.textContent='';", """liteBootDone();var out=el('libraryresults');
var signature=JSON.stringify(list.filter(function(m){return !m.removed;}).slice(0,200).map(function(m){
  return [m._id,m.name,m.poster,m.type];
}));
if(out.piLibrarySignature===signature){filterLibrary();return;}
out.piLibrarySignature=signature;out.textContent='';""",1)
library=library.replace("window.scrollTo(0,0)}})})};","window.scrollTo(0,0)}});filterLibrary()})};",1)
html=html[:library_start]+library+html[library_end:]
trend_start=html.index("var grid=node('div','',root);grid.className='liteTrendingGrid';")
trend_end=html.index("function runHomeSearch",trend_start)
trend=html[trend_start:trend_end]
orig="var b=node('button','',grid),im=node('img','',b);im.alt=t.title||t.name;im.src=tmdbImage(t.poster_path||t.profile_path,'w185');b.setAttribute('aria-label',im.alt);"
assert orig in trend
trend=trend.replace(".filter(function(t){return t.poster_path||t.profile_path})",
                    ".filter(function(t){return t.poster_path||t.profile_path||t.media_type==='person'||kind==='person'})")
trend=trend.replace(orig,"""var b=node('button','',grid), mediaKind=t.media_type||kind;
piSearchPoster(b,t,mediaKind);
if(mediaKind==='person'){
  b.onclick=function(){actorProfile({name:t.name,tmdbId:t.id,image:{medium:tmdbImage(t.profile_path,'w185')}},el('homeSearchPanel'));};
  return;
}""")
html=html[:trend_start]+trend+html[trend_end:]
search_start=html.index("function runHomeSearch")
search_end=html.index("el('homeSearchToggle').onclick",search_start)
search=html[search_start:search_end]
search=search.replace("rows.forEach(function(t){", """var grid=node('div','',out);grid.className='liteTrendingGrid';
rows.forEach(function(t){""",1)
card_start=search.index("var b=node('button','',out);")
card_end=search.index("b.onclick=function()",card_start)
search=search[:card_start]+"""var b=node('button','',grid),kind=t.media_type,url=tmdbImage(t.profile_path||t.poster_path,'w185');
piSearchPoster(b,t,kind);
"""+search[card_end:]
html=html[:search_start]+search+html[search_end:]
# Native X can close immediately. The closed event retains the confirmed
# position and restores the shell using the existing library pipeline.
html=html.replace("    done();\n  }\n};\n\nwindow.liteNativeOffline", """    done();
  }
  if(event==='closed'&&!rec.offline&&!el('player').hidden){
    liteCancelled=true;
    liteClosePanel();
    exitExpanded();
    show('detail');
    var modal=el('detail').querySelector('.sourceModal');
    if(modal)modal.hidden=true;
  }
};

window.liteNativeOffline""",1)
html = html.replace('Remove from Stremio library?', 'Remove from your library?')
resume_start=html.index("action('Remove from Continue Watching'")
resume_end=html.index("layer.onclick=",resume_start)
resume=html[resume_start:resume_end]
resume=resume.replace("}catch(e){}})", "}catch(e){}piToast('Removed from Continue Watching');})")
html=html[:resume_start]+resume+html[resume_end:]
actor_start=html.index("function tmdbActor(")
actor_end=html.index("function ",html.index("var button=node('button','Show more titles',panel);",actor_start))
actor=html[actor_start:actor_end]
actor_art=actor.index("if(url){var im=node('img','',card)")
actor_action=actor.index("card.onclick=",actor_art)
actor=actor[:actor_art]+"""card.setAttribute('aria-label',t.title||t.name);
var frame=node('span','',card);frame.className='piArtFrame';
var label=node('span',t.title||t.name,frame), image=node('img','',frame);image.alt='';
piPosterImage({id:'tmdb:'+kind+':'+t.id,type:kind==='tv'?'series':'movie',poster:url},image,label);"""+actor[actor_action:]
html=html[:actor_start]+actor+html[actor_end:]
html=html.replace("node('h3',c.name,parent);var row=node('div','',parent);row.className='relatedList';", """var section=node('section','',el('detail'));section.className='relatedSection piDetailCollection';
node('h3',c.name,section);var row=node('div','',section);row.className='relatedList';""",1)
html=html.replace("meta.tmdbRating!=null?'TMDB '+Number(meta.tmdbRating).toFixed(1):meta.imdbRating?'IMDb '+meta.imdbRating:'',","",1)
html=html.replace("if(best&&subtitleFetch===initialFetch&&!el('subtitleSelect').value)", "if(pref('piAutoSubtitles','on')!=='off'&&best&&subtitleFetch===initialFetch&&!el('subtitleSelect').value)",1)
resume_memory_start=html.index("function nativeUIKitRememberResume(")
resume_memory_end=html.index("function nativeUIKitCaptions(",resume_memory_start)
resume_memory=html[resume_memory_start:resume_memory_end].replace("  renderContinue();",
    "  requestAnimationFrame(function(){renderContinue();});",1)
html=html[:resume_memory_start]+resume_memory+html[resume_memory_end:]
related_start=html.index("var placeholder=node('span',name,card);placeholder.className='litePosterFallback';placeholder.hidden=true;")
related_end=html.index("card.onclick=",related_start)
html=html[:related_start]+"""var placeholder=node('span',name,card);placeholder.className='litePosterFallback';
var im=node('img','',card);im.alt='';
piPosterImage({id:'tmdb:'+kind+':'+t.id,type:kind==='tv'?'series':'movie',poster:tmdbImage(t.poster_path,'w342')},im,placeholder);"""+html[related_end:]
collection_start=html.index("im.hidden=!poster;fallback.hidden=!!poster;")
collection_end=html.index("b.onclick=",collection_start)
html=html[:collection_start]+"""piPosterImage({id:'tmdb:movie:'+p.id,type:'movie',poster:poster},im,fallback);"""+html[collection_end:]
cw_start=html.index("function renderContinue(){")
cw_end=html.index("function renderCwVertical",cw_start)
cw=html[cw_start:cw_end].replace("closeCwPopup();var out=el('continueList');out.textContent='';","var out=el('continueList');",1)
cw=cw.replace("if(!items.length)node('p','No unfinished titles found.',out);", """var signature=JSON.stringify(items.map(function(item){
  return [item._id,item.name,item.poster,item.removed,item.temp,item.state.video_id,item.state.timeOffset,item.state.duration];
}));
if(out.piCwSignature===signature&&out.children.length)return;
out.piCwSignature=signature;closeCwPopup();out.textContent='';
if(!items.length)node('p','No unfinished titles found.',out);""",1)
html=html[:cw_start]+cw+html[cw_end:]
html = html.replace('</head>', """<style>
html body.detailView.compactTitleActions #detail .heroActions button.libraryIcon,
html body.detailView.compactTitleActions #detail .heroActions button.heroDownload,
html body.detailView.compactTitleActions #detail .heroActions button.piCircle {
  -webkit-appearance:none!important;appearance:none!important;
  display:inline-flex!important;align-items:center!important;justify-content:center!important;
  box-sizing:border-box!important;width:46px!important;height:46px!important;
  min-width:46px!important;min-height:46px!important;max-width:46px!important;max-height:46px!important;
  flex:0 0 46px!important;border:1px solid #555!important;border-radius:23px!important;
  margin:0 8px 0 0!important;padding:0!important;background:#202020!important;
  color:#aaa!important;line-height:1!important;box-shadow:none!important;transform:none!important;
  overflow:hidden!important;align-self:center!important
}
html body.detailView.compactTitleActions #detail .heroActions button.heroResume{order:-3!important}
html body.detailView.compactTitleActions #detail .heroActions button.libraryIcon{order:-2!important}
html body.detailView.compactTitleActions #detail .heroActions button.heroDownload{order:-1!important;color:#fff!important}
html body.detailView.compactTitleActions #detail .heroActions button.piWatched{order:1!important}
html body.detailView.compactTitleActions #detail .heroActions button.piPreference{order:2!important}
html body.detailView.compactTitleActions #detail .heroActions button.piWatched[aria-pressed=true],
html body.detailView.compactTitleActions #detail .heroActions button.piPreference:not([data-preference=neutral]){color:#fff!important}
html body.detailView.compactTitleActions #detail .heroActions button.piCircle svg,
html body.detailView.compactTitleActions #detail .heroActions button.heroDownload svg{display:block!important;width:22px!important;height:22px!important;margin:0!important;flex:none}
html body.detailView.compactTitleActions #detail .heroActions button.libraryIcon svg{display:block!important;width:22px!important;height:22px!important;flex:none;margin:0!important;fill:none!important}
html body.detailView.compactTitleActions #detail .heroActions button.libraryIcon::before,
html body.detailView.compactTitleActions #detail .heroActions button.libraryIcon[aria-pressed=true]::before{content:none!important}
.piLibrarySegment{display:flex;margin:8px 0}
.piLibrarySegment button{flex:1}
.piLibrarySegment button[aria-pressed=true]{background:#eee!important;color:#111!important}
.piCollectionSelect{display:block;min-height:44px;max-width:100%;margin:8px 0;border:1px solid #555;background:#202020;color:#fff}
:root{--pi-poster-width:126px;--pi-poster-height:189px;--pi-poster-radius:6px;--pi-poster-gap:10px}
.homeExtraTile,.piPosterGrid .homeExtraTile{width:126px!important;flex:0 0 126px!important;max-width:100%}
#results .tile,#serviceResults .tile,#libraryresults .tile,.piPosterGrid>div{
  text-align:center
}
#results .tile img,#serviceResults .tile img,#libraryresults .tile img,
body.detailView #detail .relatedList .relatedCard img,.actorPanel .actorTitle img{
  width:126px!important;height:189px!important;max-width:126px!important;max-height:189px!important;
  object-fit:cover;border-radius:6px!important
}
.actorPanel .actorTitle,.relatedSection .relatedCard{width:126px!important;min-width:126px!important;max-width:126px!important}
.actorPanel .actorTitle>strong,.actorPanel .actorTitle>small{display:none}
.actorPanel .actorTitle .piArtFrame{height:189px;padding:0}
.actorPanel .actorTitle .piArtFrame img{
  position:absolute!important;left:0;top:0;width:100%!important;height:100%!important;object-fit:cover!important
}
.piDetailCollection{box-sizing:border-box;max-width:100%}
#piToast{
  position:fixed;z-index:100000;bottom:30px;left:50%;transform:translateX(-50%);
  max-width:85%;padding:9px 14px;border-radius:12px;background:rgba(20,20,20,.92);color:#fff;
  font-size:14px;line-height:1.3;pointer-events:none;opacity:0;transition:opacity .2s ease
}
#piToast.piToastVisible{opacity:1}
.piArtFrame{display:flex;position:relative;align-items:center;justify-content:center;text-align:center;
  width:100%;padding-bottom:150%;background:#191919;border-radius:6px;overflow:hidden}
.piArtFrame>span{position:absolute;top:50%;left:6px;right:6px;transform:translateY(-50%)}
.piArtFrame img{opacity:0;position:absolute;inset:0;top:0;left:0;width:100%!important;height:100%!important;object-fit:cover}
.piArtFrame img.piArtReady{opacity:1}
.piRecommendationTile{flex:0 0 126px}
#searchTrending{max-height:none!important;overflow:visible!important}
body.detailView #detail .relatedSection{padding:0!important;margin-left:0!important;margin-right:0!important}
/* Reuse the historical Search grid (three/six columns and an 8px gap).
   Full grid width keeps the tracks stable on incomplete rows. */
#homeSearchResults .liteTrendingGrid{width:100%;align-items:start}
#homeSearchResults .piSearchPoster{min-width:0;min-height:0;border:0;text-align:center}
#homeSearchResults .piSearchPoster .piArtFrame{border-radius:7px}
#homeSearchResults .piSearchPerson img{object-fit:contain}
#homeSearchResults .piSearchPersonName{
  display:block;margin-top:4px;padding:0 3px 4px;white-space:normal;overflow-wrap:break-word
}
/* Flexbox keeps equal cells on iOS 12. Margin spacing avoids later flex-gap support. */
#results,#serviceResults,#libraryresults,.piPosterGrid{
  display:flex!important;flex-wrap:wrap;align-items:flex-start;max-width:none!important;
  overflow:visible!important;max-height:none!important;width:100%!important;box-sizing:border-box
}
#results[hidden],#serviceResults[hidden],#libraryresults[hidden],.piPosterGrid[hidden]{display:none!important}
#results .tile,#serviceResults .tile,#libraryresults .tile,.piPosterGrid>div{
  flex:0 0 calc(var(--pi-cell, 20%) - 10px)!important;width:calc(var(--pi-cell, 20%) - 10px)!important;
  min-width:0!important;max-width:none!important;margin:5px!important;box-sizing:border-box
}
#serviceResults>button:not(.tile),#serviceResults>p{flex-basis:100%}
#results .tile img,#serviceResults .tile img,#libraryresults .tile img{width:126px!important;height:189px!important;object-fit:cover;border-radius:6px!important}
.piPosterGrid .homeExtraTile{width:100%}
.piSharedTile{position:relative;background:#191919!important;border:0!important;min-height:130px}
.piSharedTile img.piArtPending{opacity:0}
.piTileFallback{position:absolute;top:32%;left:8px;right:8px;text-align:center;color:#eee;font-size:13px;pointer-events:none}
.piArtFrame .piArtPending,.relatedCard img.piArtPending{opacity:0}
.piContextAccess,.piContextOverlay{display:none!important}
.piAddonRow{margin:8px 0;padding:10px;border-bottom:1px solid #383838}
.piAddonRow small{display:block}
#searchTrending,#homeSearchPanel,#homeSearchResults{max-height:none!important;overflow:visible!important}
</style></head>""")
shell.write_text(html)
if "--shell-only" in sys.argv:
    sys.exit(0)

native = Path("native/main.m").read_text()
native = native.replace('    NSURL *url = HTTPSURL(payload[@"url"]);', '''    NSURL *url = HTTPSURL(payload[@"url"]);
    BOOL migrationRead = [url.host isEqual:@"api.strem.io"] &&
        [@[@"/api/datastoreGet", @"/api/addonCollectionGet"] containsObject:url.path];
    BOOL traktRead = [url.host isEqual:@"api.trakt.tv"] && [String(payload[@"method"]) isEqual:@"GET"] &&
        [@[@"/sync/history", @"/sync/watchlist", @"/sync/ratings", @"/sync/playback"] containsObject:url.path];
    if (!migrationRead && !traktRead) {
        [self send:@"__nativeReply" arguments:@[identifier, @403, @"", @"Legacy account access is read-only."]];
        return;
    }''', 1)
native = native.replace('        if ([name isEqual:@"pause"] || [name isEqual:@"resume"]) {',
                        '        if ([name isEqual:@"close"]) { [app.player close]; return; }\n'
                        '        if ([name isEqual:@"pause"] || [name isEqual:@"resume"]) {',1)
native = '#import "PIStore.h"\n#import "PISubtitles.h"\n#import "PIArtwork.h"\n' + native
marker = '    if ([message.name isEqual:@"stremioAPI"]) {'
assert native.count(marker) == 1
native = native.replace(marker, '''    if ([message.name isEqual:@"piData"]) {
        NSString *requestID = String(body[@"id"]);
        if (!requestID.length) return;
        void (^reply)(id, NSString *) = ^(id result, NSString *error) {
            [self send:@"__piReply" arguments:@[requestID, result ?: NSNull.null, error ?: @""]];
        };
        if ([String(body[@"action"]) hasPrefix:@"os"]) PISubtitleRequest(body, reply);
        else if ([String(body[@"action"]) isEqual:@"posterThumbnail"]) PIArtworkRequest(body[@"value"], reply);
        else PIDataRequest(body, reply);
        return;
    }
''' + marker)
native = native.replace('@[@"stremioAPI", @"stremioMedia"]', '@[@"stremioAPI", @"stremioMedia", @"piData"]')
assert '"piData"]' in native
marker = '    if ([action isEqual:@"openTrailer"]) {'
assert native.count(marker) == 1
native = native.replace(marker, '''    if ([action isEqual:@"piExport"]) {
        NSString *json = String(body[@"json"]);
        if (!json.length || json.length > 24*1024*1024) return;
        NSURL *url = [NSURL fileURLWithPath:[NSTemporaryDirectory() stringByAppendingPathComponent:
            [NSString stringWithFormat:@"Stremio-Lite-PI-%@.json", NSUUID.UUID.UUIDString]]];
        if (![json writeToURL:url atomically:YES encoding:NSUTF8StringEncoding error:nil]) return;
        UIViewController *root = self.window.rootViewController;
        UIActivityViewController *sheet = [[UIActivityViewController alloc] initWithActivityItems:@[url] applicationActivities:nil];
        sheet.popoverPresentationController.sourceView = root.view;
        sheet.popoverPresentationController.sourceRect = CGRectMake(CGRectGetMidX(root.view.bounds), CGRectGetMidY(root.view.bounds), 1, 1);
        sheet.completionWithItemsHandler = ^(UIActivityType type, BOOL completed, NSArray *items, NSError *error) {
            [NSFileManager.defaultManager removeItemAtURL:url error:nil];
        };
        [root presentViewController:sheet animated:YES completion:nil];
        return;
    }
''' + marker)
native = native.replace("WKNavigationDelegate,", "WKNavigationDelegate, WKUIDelegate,", 1)
native = native.replace("    self.web.navigationDelegate = self;", "    self.web.navigationDelegate = self;\n    self.web.UIDelegate = self;", 1)
native = native.replace("@implementation App", """@implementation App
- (void)webView:(WKWebView *)webView runJavaScriptConfirmPanelWithMessage:(NSString *)message
    initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(BOOL))completion {
    UIViewController *root = self.window.rootViewController;
    if (webView != self.web || !frame.isMainFrame || ![self isShell:webView.URL] || root.presentedViewController) {
        completion(NO);
        return;
    }
    UIAlertController *alert = [UIAlertController alertControllerWithTitle:@"Stremio Lite PI" message:message
        preferredStyle:UIAlertControllerStyleAlert];
    [alert addAction:[UIAlertAction actionWithTitle:@"Cancel" style:UIAlertActionStyleCancel handler:^(UIAlertAction *action){completion(NO);}]];
    [alert addAction:[UIAlertAction actionWithTitle:@"Continue" style:UIAlertActionStyleDefault handler:^(UIAlertAction *action){completion(YES);}]];
    [root presentViewController:alert animated:YES completion:nil];
}
- (void)webView:(WKWebView *)webView runJavaScriptAlertPanelWithMessage:(NSString *)message
    initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(void))completion {
    UIViewController *root = self.window.rootViewController;
    if (webView != self.web || !frame.isMainFrame || ![self isShell:webView.URL] || root.presentedViewController) {
        completion();
        return;
    }
    UIAlertController *alert = [UIAlertController alertControllerWithTitle:@"Stremio Lite PI" message:message
        preferredStyle:UIAlertControllerStyleAlert];
    [alert addAction:[UIAlertAction actionWithTitle:@"OK" style:UIAlertActionStyleDefault handler:^(UIAlertAction *action){completion();}]];
    [root presentViewController:alert animated:YES completion:nil];
}
""", 1)
Path(sys.argv[2]).write_text(native)

trailer = Path("native/SLTrailer.m").read_text()
trailer = trailer.replace("self.view.backgroundColor = UIColor.blackColor;", "self.view.backgroundColor = [UIColor colorWithWhite:0 alpha:.76];", 1)
trailer = trailer.replace("    self.web.navigationDelegate = self;", """    self.web.navigationDelegate = self;
    self.web.opaque = NO;
    self.web.backgroundColor = UIColor.blackColor;
    self.web.scrollView.backgroundColor = UIColor.blackColor;
    self.web.layer.cornerRadius = 12;
    self.web.clipsToBounds = YES;""", 1)
trailer = trailer.replace("    close.accessibilityLabel", """    close.backgroundColor = [UIColor colorWithWhite:.16 alpha:1];
    close.layer.cornerRadius = 22;
    close.titleLabel.font = [UIFont systemFontOfSize:28 weight:UIFontWeightMedium];
    close.accessibilityLabel""",1)
trailer = trailer.replace("""    [NSLayoutConstraint activateConstraints:@[
        [stack.topAnchor constraintEqualToAnchor:safe.topAnchor constant:10],
        [stack.leadingAnchor constraintEqualToAnchor:safe.leadingAnchor constant:16],
        [stack.trailingAnchor constraintEqualToAnchor:safe.trailingAnchor constant:-16],
        [stack.bottomAnchor constraintEqualToAnchor:safe.bottomAnchor constant:-10]
    ]];""","""    NSLayoutConstraint *width = [stack.widthAnchor constraintEqualToAnchor:safe.widthAnchor multiplier:.78];
    width.priority = UILayoutPriorityDefaultHigh;
    [NSLayoutConstraint activateConstraints:@[
        width,
        [stack.widthAnchor constraintLessThanOrEqualToConstant:580],
        [stack.heightAnchor constraintLessThanOrEqualToAnchor:safe.heightAnchor constant:-32],
        [stack.centerXAnchor constraintEqualToAnchor:safe.centerXAnchor],
        [stack.centerYAnchor constraintEqualToAnchor:safe.centerYAnchor],
        [self.web.heightAnchor constraintEqualToAnchor:self.web.widthAnchor multiplier:9.0/16.0]
    ]];""")
trailer = trailer.replace("@property BOOL direct, closing, verifying, started;", """@property BOOL direct, closing, verifying, started, piExpanded;
@property(nonatomic,strong) NSLayoutConstraint *piCompactWidth;
@property(nonatomic,strong) NSLayoutConstraint *piExpandedWidth;
@property(nonatomic,strong) UIButton *piExpand;""")
trailer = trailer.replace("    UIStackView *header = [[UIStackView alloc] initWithArrangedSubviews:@[title,close]];", """    self.piExpand = [self button:@"Expand" action:@selector(togglePIExpanded)];
    self.piExpand.accessibilityLabel = @"Expand trailer";
    UIStackView *header = [[UIStackView alloc] initWithArrangedSubviews:@[title,self.piExpand,close]];
    header.spacing = 8;
    [self.piExpand.heightAnchor constraintGreaterThanOrEqualToConstant:44].active = YES;""")
trailer = trailer.replace("    [NSLayoutConstraint activateConstraints:@[\n        width,", """    self.piCompactWidth = [stack.widthAnchor constraintLessThanOrEqualToConstant:580];
    self.piExpandedWidth = [stack.widthAnchor constraintEqualToAnchor:safe.widthAnchor constant:-16];
    self.piExpandedWidth.priority = UILayoutPriorityDefaultHigh + 1;
    [NSLayoutConstraint activateConstraints:@[
        width,""").replace("        [stack.widthAnchor constraintLessThanOrEqualToConstant:580],","        self.piCompactWidth,")
trailer = trailer.replace("- (void)record {", """- (void)togglePIExpanded {
    self.piExpanded = !self.piExpanded;
    self.piCompactWidth.active = !self.piExpanded;
    self.piExpandedWidth.active = self.piExpanded;
    [self.piExpand setTitle:self.piExpanded ? @"Compact" : @"Expand" forState:UIControlStateNormal];
    self.piExpand.accessibilityLabel = self.piExpanded ? @"Return to compact trailer" : @"Expand trailer";
    [self.view layoutIfNeeded];
}

- (void)record {""",1)
trailer = trailer.replace("controller.modalPresentationStyle = UIModalPresentationFullScreen;", "controller.modalPresentationStyle = UIModalPresentationOverFullScreen;")
trailer = trailer.replace("&playsinline=1&fs=1", "&playsinline=1&controls=1&fs=1")
Path(sys.argv[2]).with_name("SLTrailer.m").write_text(trailer)
player = Path("native/trailer-player.html").read_text()
(output / "trailer-player.html").write_text(player.replace("&autoplay=1&fs=1", "&autoplay=1&controls=1&fs=1"))
