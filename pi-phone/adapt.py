"""Layer the phone or optional migration target over the packaged iPad PI shell."""
from pathlib import Path
import plistlib
import sys

mode, app, generated = sys.argv[1:]
app, generated = Path(app), Path(generated)
shell = app / "Lite/index.html"
html = shell.read_text()
native_file = generated / "main.m"
native = native_file.read_text()

def change(source, marker, replacement):
    if source.count(marker) != 1:
        raise ValueError("Unexpected source marker: " + marker[:120])
    return source.replace(marker, replacement, 1)

info = plistlib.loads(Path("pi/Info.plist").read_bytes())
phone_build = "5"
label = f"iPhone Build {phone_build}" if mode == "phone" else "iPad Build 8 · Configuration Transfer"
html = change(html, "Project Independence · Build 7", "Project Independence · " + label)
transfer = Path("pi-phone/transfer.js").read_text()
if mode != "phone":
    transfer = transfer[:transfer.index("function piTransferPlan")]
html = change(html, "var saved=piProfile;", transfer + "\nvar saved=piProfile;")
native = '#import "PITransfer.h"\n' + native
native = change(native, '        if ([String(body[@"action"]) hasPrefix:@"os"])', '''        NSString *action = String(body[@"action"]);
        if ([action isEqual:@"transferEncrypt"] || [action isEqual:@"transferDecrypt"]) {
            dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
                id result = PITransfer(action, body[@"value"]);
                dispatch_async(dispatch_get_main_queue(), ^{
                    reply(result, result ? nil : @"Incorrect password, invalid file, or unsupported configuration.");
                });
            });
            return;
        }
        if ([String(body[@"action"]) hasPrefix:@"os"])''')
native = change(native, 'Stremio-Lite-PI-%@.json", NSUUID.UUID.UUIDString',
    'Stremio-Lite-PI-%@-%@.json", [body[@"transfer"] boolValue] ? @"Configuration" : @"Backup", NSUUID.UUID.UUIDString')
store = Path("pi/PIStore.m").read_text()
if mode == "phone":
    info.update(CFBundleIdentifier="com.stremiolite.pi.iphone", CFBundleVersion=phone_build,
        MinimumOSVersion="16.0", UIDeviceFamily=[1],
        UISupportedInterfaceOrientations=["UIInterfaceOrientationPortrait",
            "UIInterfaceOrientationLandscapeLeft", "UIInterfaceOrientationLandscapeRight"],
        UIApplicationSceneManifest={"UIApplicationSupportsMultipleScenes": False,
            "UISceneConfigurations": {"UIWindowSceneSessionRoleApplication": [
                {"UISceneConfigurationName": "Default Configuration", "UISceneDelegateClassName":"PIPhoneSceneDelegate"}]}})
    del info["UISupportedInterfaceOrientations~ipad"]
    del info["CFBundleIcons~ipad"]
    info["CFBundleIcons"]={"CFBundlePrimaryIcon":{"CFBundleIconFiles":["AppIcon60"],"UIPrerenderedIcon":True}}
    native = change(native, 'return self.playback ? UIInterfaceOrientationMaskLandscape : UIInterfaceOrientationMaskAll;',
        'return self.playback ? UIInterfaceOrientationMaskLandscape : UIInterfaceOrientationMaskPortrait;')
    native = change(native, '@implementation App\n', '''@implementation App
- (void)rotatePhone {
    UIViewController *root = self.window.rootViewController;
    [root setNeedsUpdateOfSupportedInterfaceOrientations];
    UIWindowSceneGeometryPreferencesIOS *geometry = [[UIWindowSceneGeometryPreferencesIOS alloc]
        initWithInterfaceOrientations:root.supportedInterfaceOrientations];
    [self.window.windowScene requestGeometryUpdateWithPreferences:geometry errorHandler:nil];
}
''').replace('[UIViewController attemptRotationToDeviceOrientation];', '[self rotatePhone];')
    native = change(native, '- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)options {',
        '- (void)attachPhoneScene:(UIWindowScene *)scene {')
    native = change(native, 'self.window = [[UIWindow alloc] initWithFrame:UIScreen.mainScreen.bounds];',
        'self.window = [[UIWindow alloc] initWithWindowScene:scene];')
    native = change(native, '    return YES;\n}\n@end\n\nint main', '''}
@end

@interface PIPhoneSceneDelegate : UIResponder <UIWindowSceneDelegate>
@property(nonatomic,strong) UIWindow *window;
@end
@implementation PIPhoneSceneDelegate
- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session options:(UISceneConnectionOptions *)options {
    if (![scene isKindOfClass:UIWindowScene.class]) return;
    App *app = (App *)UIApplication.sharedApplication.delegate;
    [app attachPhoneScene:(UIWindowScene *)scene];
    self.window = app.window;
}
- (void)sceneDidBecomeActive:(UIScene *)scene {
    App *app = (App *)UIApplication.sharedApplication.delegate;
    [app.web evaluateJavaScript:@"if(window.piPhoneForeground)window.piPhoneForeground()" completionHandler:nil];
}
@end

int main''')
    native = change(native, '- (UIViewController *)childViewControllerForStatusBarHidden',
        '- (UIStatusBarStyle)preferredStatusBarStyle { return UIStatusBarStyleLightContent; }\n- (UIViewController *)childViewControllerForStatusBarHidden')
    html = change(html, "Version 0.5.2 · Project Independence · " + label,
        "Version " + info["CFBundleShortVersionString"] + " · Project Independence · " + label)
    store = change(store, "void PIDataRequest(", '#include "PITransferStore.inc"\n\nvoid PIDataRequest(')
    store = change(store, '        if ([@[@"addonsGet"',
        '        if ([action isEqual:@"transferApply"]) result=ApplyTransfer(message[@"value"],&error);\n'
        '        else if ([@[@"addonsGet"')
    store = change(store, '([action hasPrefix:@"subtitle"]?', '([action hasPrefix:@"tmdb"]?@"pi-tmdb-v1":[action hasPrefix:@"subtitle"]?')
    store = change(store, '@"subtitleGet",@"subtitlePut"', '@"subtitleGet",@"subtitlePut",@"tmdbGet",@"tmdbPut"')
    html = change(html, "function tmdbKey(){try{return localStorage.getItem('liteTmdbKey')||''}catch(e){return ''}}",
        "var piPhoneTMDB='';function tmdbKey(){return piPhoneTMDB}")
    html = change(html, "localStorage.setItem('liteTmdbKey',k);configState();el('tmdbStatus').textContent='Key saved on this device. Test connection next.'",
        "piData('tmdbPut',{key:k},function(error){if(!error)piPhoneSetTMDB(k);el('tmdbStatus').textContent=error?error.message:'Key saved securely. Test connection next.';});")
    html = change(html, "localStorage.removeItem('liteTmdbKey')", "piData('tmdbPut',{},function(error){if(!error)piPhoneSetTMDB('');else el('tmdbStatus').textContent=error.message;});")
    html = change(html, "localStorage.getItem('liteStrictCompat')!=='off'", "localStorage.getItem('liteStrictCompat')==='on'")
    html = html.replace('Turn off the iPad filter to see all sources.', 'Turn off legacy compatibility to see all sources.')
    html = change(html, 'Smart compatibility · up to 1080p</label>', 'Legacy MP4 compatibility · 720p / 1080p</label>')
    html = change(html, "  if (source.height > 1080) return 'Above 1080p';\n  if (source.unsupported) return 'Unsupported video codec or profile';",
        """  if (el('compat').checked) {
    if (source.height > 1080) return 'Above 1080p';
    if (source.unsupported) return 'Unsupported video codec or profile';
  }""")
    html = change(html, "  if (/\\b(?:4k|5k|6k|8k|uhd|qhd|2k|1440|2160|4320)\\b/i.test(label)) height = Math.max(height, 1440);",
        "  if (/\\b(?:4k|uhd|2160)\\b/i.test(label)) height = Math.max(height, 2160);\n"
        "  else if (/\\b(?:5k|6k|8k|qhd|2k|1440|4320)\\b/i.test(label)) height = Math.max(height, 1440);")
    html = change(html, "score:Number(row.getAttribute('data-score')),start:startSource",
        "score:Number(row.getAttribute('data-score'))+(piPhoneQualityMatch(quality)?1200:0),start:startSource")
    html = change(html, 'x.quality.toLowerCase()==="1080p"', 'piPhoneQualityMatch(x.quality)')
    html = change(html, "piCloudEnabled=!!config.refresh;",
        "piCloudEnabled=!!config.refresh;if(config.key&&!piCloudEnabled&&!piCloudURL.value){piCloudURL.value=config.origin;piCloudKey.value=config.key;piCloudEmail.value=config.email||'';}")
    html = change(html, "return piNativeAsync('syncPut',config);\n      });\n    }).then(function(){return 'Connected. Choose Sync Now to reconcile personal records.';});",
        "return piNativeAsync('syncPut',config).then(function(){return piSync(config,session);});\n      });\n    });")
    # The iPad marker also opened a fixed, scroll-locked desktop title sheet.
    # Keep it for header/compact action styling and opt out of the sheet on iPhone.
    html = change(html, "function liteCenteredTitle(){\n",
        "function liteCenteredTitle(){\n  if(document.documentElement.classList.contains('piPhone'))return false;\n")
    old_ratings = """var ratings=node('p',meta.imdbRating?'IMDb '+meta.imdbRating+'/10':meta.tmdbRating!=null?'TMDB '+Number(meta.tmdbRating).toFixed(1)+'/10':'Rating unavailable',body);ratings.className='desktopRatings';if(tmdbKey())tmdbFind(m,function(e,t){if(!e&&t.vote_count>0&&document.documentElement.contains(ratings))ratings.textContent+=' · TMDB '+Number(t.vote_average).toFixed(1)+'/10'});"""
    html = change(html, old_ratings, "piPhoneRatings(body,meta,m);")
    html = change(html, "synopsis.className='desktopSynopsis';synopsis.open=true;",
        "synopsis.className='desktopSynopsis';")
    # Reuse the existing PI poster renderer without Home's quick-resume flag.
    html = change(html, "  var rail=piRail(piContinueLibrary,'Continue Watching');",
        "  var rail=piRail(piContinueLibrary,'Continue Watching');\n"
        "  rail.className='piPosterGrid piPhoneLibraryContinue';")
    html = change(html, "    piCard(rail,item);\n  });\n  if(!rail.children.length)",
        "    var cell=node('div','',rail);\n"
        "    piCard(cell,Object.assign({},item,{quickResume:false}));\n"
        "  });\n  if(!rail.children.length)")
    html = change(html, "function detail(m){\n",
        "function detail(m){\n  browseScroll.detail=0;\n")
    html = change(html, 'var saved=piProfile;', Path("pi-phone/phone.js").read_text() + '\nvar saved=piProfile;')
    html = change(html, '</head>', '<style>'+Path("pi-phone/phone.css").read_text()+'</style></head>')
else:
    info["CFBundleVersion"]="8"

shell.write_text(html)
native_file.write_text(native)
(generated / "PIStore.m").write_text(store)
(app / "Info.plist").write_bytes(plistlib.dumps(info))
