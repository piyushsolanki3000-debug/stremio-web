"""Apply PI's shell and secure storage to the established AppKit targets."""
from pathlib import Path
import plistlib
import sys

resources, generated, contents = map(Path, sys.argv[1:])
shell = resources / "Lite/index.html"
html = shell.read_text()
main = generated / "main.m"
native = main.read_text()
store = Path("pi/PIStore.m").read_text()

def change(source, marker, replacement):
    if source.count(marker) != 1:
        raise ValueError("Unexpected source marker: " + marker[:100])
    return source.replace(marker, replacement, 1)

info = plistlib.loads(Path("macos/Info.plist").read_bytes())
info.update(CFBundleName="Stremio Lite PI", CFBundleDisplayName="Stremio Lite PI",
            CFBundleIdentifier="com.stremiolite.pi.macos", CFBundleVersion="1", CFBundleShortVersionString="0.6.0")
(contents / "Info.plist").write_bytes(plistlib.dumps(info))

html = change(html, "Version 0.5.2 · Project Independence · Build 7",
              f"Version {info['CFBundleShortVersionString']} · Project Independence · macOS Build {info['CFBundleVersion']}")
html = change(html, "> Stremio Lite</a>", "> Stremio Lite PI</a>")
html = change(html, "    piCard(rail,item);\n  });\n  if(!rail.children.length)",
              "    piCard(node('div','',rail),Object.assign({},item,{quickResume:false}));\n  });\n  if(!rail.children.length)")
html = change(html, "  var rail=piRail(piContinueLibrary,'Continue Watching');",
              "  var rail=piRail(piContinueLibrary,'Continue Watching');\n  rail.className='piPosterGrid piMacContinue';")
html = change(html, "ratings.textContent+=' · TMDB '+Number(t.vote_average).toFixed(1)+'/10'",
              """ratings.textContent=(meta.imdbRating?'IMDb '+meta.imdbRating+'/10 · ':'')+'TMDB '+Number(t.vote_average).toFixed(1)+'/10'""")
html = change(html, "if(tmdbKey())tmdbFind(m,function(e,t){if(!e&&t.vote_count>0&&document.documentElement.contains(ratings))",
              "if(tmdbKey()&&meta.tmdbRating==null)tmdbFind(m,function(e,t){if(!e&&t&&t.vote_count>0&&document.documentElement.contains(ratings))")
html = change(html, "function tmdbKey(){try{return localStorage.getItem('liteTmdbKey')||''}catch(e){return ''}}",
              "var piMacTMDB='';function tmdbKey(){return piMacTMDB}")
html = change(html, "localStorage.setItem('liteTmdbKey',k);configState();el('tmdbStatus').textContent='Key saved on this device. Test connection next.'",
              "piData('tmdbPut',{key:k},function(error){if(!error)piMacSetTMDB(k);el('tmdbStatus').textContent=error?error.message:'Key saved securely.';});")
html = change(html, "localStorage.removeItem('liteTmdbKey')",
              "piData('tmdbPut',{},function(error){if(!error)piMacSetTMDB('');});")
html = change(html, "localStorage.getItem('liteStrictCompat')!=='off'", "localStorage.getItem('liteStrictCompat')==='on'")
html = html.replace("Smart compatibility · up to 1080p", "Prefer compatible containers")
html = change(html, "  if (/\\b(?:4k|5k|6k|8k|uhd|qhd|2k|1440|2160|4320)\\b/i.test(label)) height = Math.max(height, 1440);",
              "  if (/\\b(?:4k|uhd|2160)\\b/i.test(label)) height = Math.max(height, 2160);\n"
              "  else if (/\\b(?:5k|6k|8k|qhd|2k|1440|4320)\\b/i.test(label)) height = Math.max(height, 1440);")
html = change(html, "score:Number(row.getAttribute('data-score')),start:startSource",
              "score:Number(row.getAttribute('data-score'))+(piMacQualityMatch(quality)?1200:0),start:startSource")
html = change(html, 'x.quality.toLowerCase()==="1080p"', 'piMacQualityMatch(x.quality)')
html = change(html, "piCloudEnabled=!!config.refresh;",
              "piCloudEnabled=!!config.refresh;if(config.key&&!piCloudEnabled&&!piCloudURL.value){piCloudURL.value=config.origin;piCloudKey.value=config.key;piCloudEmail.value=config.email||'';}")
html = change(html, "return piNativeAsync('syncPut',config);\n      });\n    }).then(function(){return 'Connected. Choose Sync Now to reconcile personal records.';});",
              "return piNativeAsync('syncPut',config).then(function(){return piSync(config,session);});\n      });\n    });")
# Use a cancellable request only for typed searches. Keep the existing card actions.
search_start=html.index("function runHomeSearch()")
search_end=html.index("el('homeSearchToggle').onclick",search_start)
search=html[search_start:search_end]
search=change(search,"function runHomeSearch(){drawGlobalRecent();","function runHomeSearch(){piMacCancelSearch();drawGlobalRecent();")
search=change(search,"tmdb('search/'+kindFilter+'?include_adult=false&query='+encodeURIComponent(q),function(e,d){",
    "var path='search/'+kindFilter+'?include_adult=false&query='+encodeURIComponent(q),page=0,seen=Object.create(null),grid=null;\n"
    "function append(){piMacRequestSearch(path,page+1,function(e,d){")
search=change(search,"status.textContent='Search unavailable';return","status.textContent='Search unavailable. Change the query to retry.';return")
search=change(search,".slice(0,18);status.textContent=rows.length?'Select a result':'No matches';var grid=node('div','',out);grid.className='liteTrendingGrid';",
    ";page++;if(!grid){grid=node('div','',out);grid.className='liteTrendingGrid';}\n"
    "status.textContent=rows.length?'Select a result':page===1?'No matches':'';")
search=change(search,"rows.forEach(function(t){var b=", "rows.forEach(function(t){var key=t.media_type+':'+t.id;if(seen[key])return;seen[key]=true;var b=")
assert search.endswith("})})}")
search=search[:-5]+"""});
if(page<Math.min(Number(d.total_pages)||1,500)){
  var more=node('button','Load more results',out);more.className='piMacMoreSearch';
  more.onclick=function(){more.remove();append();};
}
});}
append();}
"""
html=html[:search_start]+search+html[search_end:]
html=change(html,"el('homeSearch').oninput=function(){clearTimeout(homeSearchTimer);",
    "el('homeSearch').oninput=function(){piMacCancelSearch();clearTimeout(homeSearchTimer);")
html = change(html, "var saved=piProfile;", Path("pi-macos/transfer.js").read_text()+"\n"+Path("pi-macos/desktop.js").read_text()+"\nvar saved=piProfile;")
html = change(html, '</head>', '<style>'+Path("pi-macos/desktop.css").read_text()+'</style></head>')
shell.write_text(html)

store = change(store, '([action hasPrefix:@"subtitle"]?', '([action hasPrefix:@"tmdb"]?@"pi-tmdb-v1":[action hasPrefix:@"subtitle"]?')
store = change(store, '@"subtitleGet",@"subtitlePut"', '@"subtitleGet",@"subtitlePut",@"tmdbGet",@"tmdbPut"')
store = change(store, "void PIDataRequest(", '#include "PITransferStore.inc"\n\nvoid PIDataRequest(')
store = change(store, '        if ([@[@"addonsGet"', '        if ([action isEqual:@"transferApply"]) result=ApplyTransfer(message[@"value"],&error);\n'
               '        else if ([@[@"addonsGet"')
# AppKit receives the common Application Support directory outside a sandbox.
store = store.replace('inDomain:NSUserDomainMask appropriateForURL:nil create:YES error:nil];',
    'inDomain:NSUserDomainMask appropriateForURL:nil create:YES error:nil];\n'
    '                directory=[directory URLByAppendingPathComponent:NSBundle.mainBundle.bundleIdentifier ?: @"com.stremiolite.pi.macos" isDirectory:YES];\n'
    '                [NSFileManager.defaultManager createDirectoryAtURL:directory withIntermediateDirectories:YES attributes:nil error:NULL];')
store = change(store, '                item[(__bridge id)kSecAttrAccessible] = (__bridge id)kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly;\n','')
(generated/"PIStore.m").write_text(store)

native = '#import "PIStore.h"\n#import "PISubtitles.h"\n#import "PIArtwork.h"\n#import "PITransfer.h"\n' + native
native = change(native, 'WKNavigationDelegate,', 'WKNavigationDelegate, WKUIDelegate,')
native = change(native, 'self.window.title = @"Stremio Lite";', 'self.window.title = @"Stremio Lite PI";')
native = change(native, '@[@"stremioAPI", @"stremioMedia"]', '@[@"stremioAPI", @"stremioMedia", @"piData"]')
native = change(native, '    self.web.navigationDelegate = self;', '    self.web.navigationDelegate = self;\n    self.web.UIDelegate = self;')
native = change(native, '    if ([message.name isEqual:@"stremioAPI"]) {', '''    if ([message.name isEqual:@"piData"]) {
        NSString *requestID = String(body[@"id"]), *action = String(body[@"action"]);
        if (!requestID.length) return;
        void (^reply)(id, NSString *) = ^(id result, NSString *error) {
            [self send:@"__piReply" arguments:@[requestID,result ?: NSNull.null,error ?: @""]];
        };
        if ([action isEqual:@"transferEncrypt"] || [action isEqual:@"transferDecrypt"]) {
            dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0), ^{
                id result=PITransfer(action,body[@"value"]);
                dispatch_async(dispatch_get_main_queue(), ^{
                    reply(result,result ? nil : @"Incorrect password, invalid file, or unsupported configuration.");
                });
            });
        } else if ([action hasPrefix:@"os"]) PISubtitleRequest(body,reply);
        else if ([action isEqual:@"posterThumbnail"]) PIArtworkRequest(body[@"value"],reply);
        else if ([action isEqual:@"artworkStats"] || [action isEqual:@"artworkClear"]) PIMacArtworkControl(action,reply);
        else PIDataRequest(body,reply);
        return;
    }
    if ([message.name isEqual:@"stremioAPI"]) {''')
native = change(native, '    if ([action isEqual:@"macTrailer"]) {', '''    if ([action isEqual:@"piExport"]) {
        NSString *json=String(body[@"json"]);
        if (!json.length || json.length>24*1024*1024 || self.window.attachedSheet) return;
        NSSavePanel *panel=NSSavePanel.savePanel;
        panel.nameFieldStringValue=[body[@"transfer"] boolValue] ? @"Stremio Lite PI Configuration.json" : @"Stremio Lite PI Backup.json";
        [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse response) {
            if (response!=NSModalResponseOK) return;
            NSError *error=nil;
            if (![json writeToURL:panel.URL atomically:YES encoding:NSUTF8StringEncoding error:&error])
                [self send:@"piMacNotice" arguments:@[@"The file could not be saved. Choose a writable folder and try again."]];
        }];
        return;
    }
    if ([action isEqual:@"macTrailer"]) {''')
native = change(native, '''    BOOL stremio = [url.host isEqual:@"api.strem.io"] && [url.path hasPrefix:@"/api/"];
    BOOL trakt = [url.host isEqual:@"api.trakt.tv"] &&
        ([url.path hasPrefix:@"/sync/"] || [url.path isEqual:@"/users/settings"] ||
         [url.path isEqual:@"/oauth/token"] || [url.path isEqual:@"/scrobble/pause"]);''','''    BOOL stremio = [url.host isEqual:@"api.strem.io"] &&
        [@[@"/api/datastoreGet",@"/api/addonCollectionGet"] containsObject:url.path];
    BOOL trakt = [url.host isEqual:@"api.trakt.tv"] && [method isEqual:@"GET"] &&
        [@[@"/sync/history",@"/sync/watchlist",@"/sync/ratings",@"/sync/playback"] containsObject:url.path];''')
native = change(native, '@implementation App\n', '@implementation App\n'+Path("pi-macos/bridge.inc").read_text())
native = change(native, '    self.web.UIDelegate = self;',
    '    self.web.UIDelegate = self;\n'
    '    if ([NSProcessInfo.processInfo.arguments containsObject:@"--pi-shell-smoke"])\n'
    '        dispatch_after(dispatch_time(DISPATCH_TIME_NOW,15*NSEC_PER_SEC),dispatch_get_main_queue(),^{ exit(42); });')
main.write_text(native.replace('#import "PIArtwork.h"', '#import "PIArtwork.h"\nvoid PIMacArtworkControl(NSString *, void (^)(id,NSString *));'))

# The original AppKit chrome supplied window-relative caption coordinates.
# Fit them to the actual letterboxed picture reported by the active engine.
chrome=Path("macos/SLPlaybackChrome.m").read_text()
chrome=change(chrome,'@property(nonatomic) BOOL loading,','@property(nonatomic) NSSize piVideoSize;\n@property(nonatomic) BOOL loading,')
chrome=change(chrome,'- (void)layoutCaption {','''- (void)setPIMediaSize:(NSSize)size {
    if (NSEqualSizes(self.piVideoSize,size)) return;
    self.piVideoSize=size;
    self.needsLayout=YES;
}
- (void)layoutCaption {''')
chrome=change(chrome,'    CGFloat available = MAX(30,width*.80-36);','''    NSRect picture=self.bounds;
    if (self.piVideoSize.width>0 && self.piVideoSize.height>0) {
        CGFloat scale=MIN(width/self.piVideoSize.width,height/self.piVideoSize.height);
        NSSize fitted=NSMakeSize(self.piVideoSize.width*scale,self.piVideoSize.height*scale);
        picture=NSMakeRect((width-fitted.width)/2,(height-fitted.height)/2,fitted.width,fitted.height);
    }
    CGFloat available = MAX(30,NSWidth(picture)*.84-36);''')
chrome=change(chrome,'''    CGFloat bottom = (self.controlsHidden ? 45 : 127) + position*16;
    CGFloat y = MAX(52,MIN(height-110-textHeight,height-bottom-textHeight-10));
    self.captionPlate.frame = NSMakeRect((width-textWidth-20)/2,y,textWidth+20,textHeight+10);''','''    CGFloat edge=NSMaxY(picture)-MAX(6,NSHeight(picture)*.045);
    if (!self.controlsHidden) edge=MIN(edge,NSMinY(self.slider.frame)-4);
    CGFloat plateHeight=MIN(NSHeight(picture),textHeight+10);
    CGFloat y=MAX(NSMinY(picture),MIN(NSMaxY(picture)-plateHeight,edge-plateHeight-position*16));
    self.captionPlate.frame=NSMakeRect(NSMidX(picture)-(textWidth+20)/2,y,textWidth+20,plateHeight);''')
(generated/"SLPlaybackChrome.m").write_text(chrome)
player_file=generated/"SLPlayer.m"
player=player_file.read_text()
player=change(player,'#import "SLPlaybackChrome.h"','''#import "SLPlaybackChrome.h"
@interface SLPlaybackChrome (PIMacPicture)
- (void)setPIMediaSize:(NSSize)size;
@end''')
player=change(player,'    [self.chrome updateTime:time duration:duration confirmed:NO];','''    CGSize picture=self.vlc ? self.vlc.videoSize : self.apple.currentItem.presentationSize;
    if (picture.width>0 && picture.height>0) [self.chrome setPIMediaSize:NSMakeSize(picture.width,picture.height)];
    [self.chrome updateTime:time duration:duration confirmed:NO];''')
player_file.write_text(player)
