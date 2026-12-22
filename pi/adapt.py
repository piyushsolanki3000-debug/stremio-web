"""Generate the PI native entry point and bundled shell from the stable sources."""
from pathlib import Path
import sys

output = Path(sys.argv[1])
shell = output / "Lite/index.html"
html = shell.read_text()
marker = "var saved=null;try{saved=localStorage.getItem('liteAuth')}catch(e){}"
assert html.count(marker) == 1
html = html.replace(marker, Path("pi/independence.js").read_text() + "\nvar saved=piProfile;")
owner = "nativeOwner=localStorage.getItem('liteNativeOwner')||''"
assert html.count(owner) == 1
html = html.replace(owner, "nativeOwner=piProfile")
html = html.replace('Native iPad edition', 'Project Independence · Build 1')
html = html.replace('<h1>Stremio Lite</h1>', '<h1>Stremio Lite PI</h1>')
html = html.replace("else alert('No IMDb identifier available');", "else piOriginalDetail(piTitle(title,kind));", 1)
html = html.replace('Clear this saved playback position in Stremio?', 'Clear this saved playback position?')
html = html.replace("tile.setAttribute('data-name',m.name||'');", "tile.setAttribute('data-pi-id',m._id);tile.setAttribute('data-name',m.name||'');", 1)
html = html.replace("node('p',list.length+' library records received',out);", "")
html = html.replace("Sync progress to Stremio", "Save progress now").replace("Auto-sync progress to Stremio", "Automatically save progress")
html = html.replace('</head>', """<style>
#detail .heroActions .piWatched,#detail .heroActions .piLiked{
  width:48px!important;min-width:48px!important;height:48px!important;min-height:48px!important;
  flex:0 0 48px!important;padding:0!important;border-radius:50%!important;font-size:24px!important;
  background:#252525!important;color:#888!important;order:8
}
#detail .heroActions .piLiked{order:9}
#detail .heroActions .piWatched[aria-pressed=true],#detail .heroActions .piLiked[aria-pressed=true]{color:white!important}
#detail .heroActions .libraryIcon svg{display:none!important}
#detail .heroActions .libraryIcon::before{content:'+';font-size:22px}
#detail .heroActions .libraryIcon[aria-pressed=true]::before{content:'✓'}
</style></head>""")
shell.write_text(html)

native = Path("native/main.m").read_text()
native = native.replace('    NSURL *url = HTTPSURL(payload[@"url"]);', '''    NSURL *url = HTTPSURL(payload[@"url"]);
    BOOL migrationRead = [url.host isEqual:@"api.strem.io"] &&
        [@[@"/api/datastoreGet", @"/api/addonCollectionGet"] containsObject:url.path];
    if (!migrationRead) {
        [self send:@"__nativeReply" arguments:@[identifier, @403, @"", @"Legacy account access is read-only."]];
        return;
    }''', 1)
native = '#import "PIStore.h"\n' + native
marker = '    if ([message.name isEqual:@"stremioAPI"]) {'
assert native.count(marker) == 1
native = native.replace(marker, '''    if ([message.name isEqual:@"piData"]) {
        NSString *requestID = String(body[@"id"]);
        if (!requestID.length) return;
        PIDataRequest(body, ^(id result, NSString *error) {
            [self send:@"__piReply" arguments:@[requestID, result, error]];
        });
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
trailer = trailer.replace("controller.modalPresentationStyle = UIModalPresentationFullScreen;", "controller.modalPresentationStyle = UIModalPresentationOverFullScreen;")
Path(sys.argv[2]).with_name("SLTrailer.m").write_text(trailer)
