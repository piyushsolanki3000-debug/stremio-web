#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#import "SLDownloads.h"
#import "SLPlayer.h"
#import <math.h>
#import <sys/resource.h>
#import <mach/mach.h>

static NSString *String(id value) {
    return [value isKindOfClass:NSString.class] ? value : @"";
}

static double Number(id value) {
    return [value isKindOfClass:NSNumber.class] ? [value doubleValue] : 0;
}

static NSURL *HTTPSURL(id value) {
    NSURL *url = [NSURL URLWithString:String(value)];
    return [url.scheme.lowercaseString isEqual:@"https"] && url.host.length && !url.user &&
        !url.password && (!url.port || [url.port isEqual:@443]) ? url : nil;
}

@interface App : UIResponder <UIApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate, NSURLSessionTaskDelegate>
@property(nonatomic,strong) UIWindow *window;
@property(nonatomic,strong) SLPlayer *player;
@property(nonatomic,copy) NSString *playerToken;
@property(nonatomic,strong) WKWebView *web;
@property(nonatomic,strong) NSURL *shellURL;
@property(nonatomic,strong) SLDownloads *downloads;
@property(nonatomic,strong) NSURLSession *accounts;
@property(nonatomic,strong) WKWebView *traktWeb;
@property(nonatomic,strong) UINavigationController *traktNavigation;
@property(nonatomic,strong) NSMutableDictionary *batterySession;
@property(nonatomic,copy) NSString *batteryToken;
@property BOOL batteryInterrupted;
@end

@implementation App
- (NSDictionary *)batterySample {
    UIDevice *device = UIDevice.currentDevice;
    struct rusage usage = {0};
    getrusage(RUSAGE_SELF, &usage);
    double cpu = usage.ru_utime.tv_sec + usage.ru_utime.tv_usec / 1e6 + usage.ru_stime.tv_sec + usage.ru_stime.tv_usec / 1e6;
    mach_task_basic_info_data_t info = {0};
    mach_msg_type_number_t count = MACH_TASK_BASIC_INFO_COUNT;
    kern_return_t result = task_info(mach_task_self(), MACH_TASK_BASIC_INFO, (task_info_t)&info, &count);
    return @{@"battery": @(device.batteryLevel), @"charging": @(device.batteryState),
        @"uptime": @(NSProcessInfo.processInfo.systemUptime), @"cpuSeconds": @(cpu),
        @"memoryMB": @(result == KERN_SUCCESS ? info.resident_size / 1048576.0 : -1),
        @"brightness": @(UIScreen.mainScreen.brightness), @"thermal": @(NSProcessInfo.processInfo.thermalState)};
}
- (BOOL)batteryEnabled {
    return ![NSUserDefaults.standardUserDefaults objectForKey:@"liteBatteryEnabled"] ||
        [NSUserDefaults.standardUserDefaults boolForKey:@"liteBatteryEnabled"];
}
- (void)batteryChanged:(NSNotification *)note {
    if (self.batterySession) self.batteryInterrupted = YES;
}
- (void)batteryReport {
    [self send:@"liteBatteryReport" arguments:@[@{@"schema":@1, @"enabled":@([self batteryEnabled]),
        @"version":[NSBundle.mainBundle objectForInfoDictionaryKey:@"CFBundleShortVersionString"] ?: @"",
        @"os":UIDevice.currentDevice.systemVersion, @"device":UIDevice.currentDevice.model,
        @"current":[self batterySample], @"sessions":[NSUserDefaults.standardUserDefaults arrayForKey:@"liteBatterySessions"] ?: @[]}]];
}
- (void)batteryEvent:(NSString *)event token:(NSString *)token player:(SLPlayer *)player {
    if (![self batteryEnabled]) return;
    if ([event isEqual:@"ready"]) {
        self.batteryToken = token;
        self.batteryInterrupted = NO;
        self.batterySession = [[self batterySample] mutableCopy];
        return;
    }
    if ([event isEqual:@"progress"] || ![self.batteryToken isEqual:token] || !self.batterySession) return;
    NSDictionary *start = self.batterySession, *end = [self batterySample];
    double elapsed = Number(end[@"uptime"]) - Number(start[@"uptime"]);
    double drain = (Number(start[@"battery"]) - Number(end[@"battery"])) * 100;
    BOOL valid = elapsed >= 600 && Number(start[@"battery"]) >= 0 && Number(end[@"battery"]) >= 0 &&
        [start[@"charging"] integerValue] == UIDeviceBatteryStateUnplugged &&
        [end[@"charging"] integerValue] == UIDeviceBatteryStateUnplugged && !self.batteryInterrupted && drain >= 0;
    NSMutableDictionary *entry = [@{@"date":@([[NSDate date] timeIntervalSince1970]), @"seconds":@(elapsed),
        @"start":start, @"end":end, @"valid":@(valid), @"interrupted":@(self.batteryInterrupted),
        @"version":[NSBundle.mainBundle objectForInfoDictionaryKey:@"CFBundleShortVersionString"] ?: @"", @"result":event, @"engine": [player batteryDiagnostics] ?: @{}} mutableCopy];
    if (valid) entry[@"percentPerHour"] = @(drain * 3600 / elapsed);
    NSMutableArray *history = [[NSUserDefaults.standardUserDefaults arrayForKey:@"liteBatterySessions"] mutableCopy] ?: [NSMutableArray array];
    [history insertObject:entry atIndex:0];
    while (history.count > 20) [history removeLastObject];
    [NSUserDefaults.standardUserDefaults setObject:history forKey:@"liteBatterySessions"];
    self.batterySession = nil;
    self.batteryToken = nil;
}
- (BOOL)isShell:(NSURL *)url {
    NSURLComponents *parts = [NSURLComponents componentsWithURL:url resolvingAgainstBaseURL:NO];
    parts.fragment = nil;
    parts.query = nil;
    return parts.URL.isFileURL && [parts.URL.path isEqual:self.shellURL.path];
}

- (void)send:(NSString *)method arguments:(NSArray *)arguments {
    if (![self isShell:self.web.URL]) return;
    NSData *data = [NSJSONSerialization dataWithJSONObject:arguments options:0 error:NULL];
    NSString *json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    if (!json) return;
    json = [[json stringByReplacingOccurrencesOfString:@"\u2028" withString:@"\\u2028"]
            stringByReplacingOccurrencesOfString:@"\u2029" withString:@"\\u2029"];
    NSString *script = [NSString stringWithFormat:@"window.%@ && window.%@.apply(null,%@)", method, method, json];
    [self.web evaluateJavaScript:script completionHandler:nil];
}

- (void)accountRequest:(NSDictionary *)payload {
    NSString *identifier = String(payload[@"id"]), *body = String(payload[@"body"]);
    NSURL *url = HTTPSURL(payload[@"url"]);
    NSString *method = String(payload[@"method"]);
    BOOL stremio = [url.host isEqual:@"api.strem.io"] && [url.path hasPrefix:@"/api/"];
    BOOL trakt = [url.host isEqual:@"api.trakt.tv"] &&
        ([url.path hasPrefix:@"/sync/"] || [url.path isEqual:@"/users/settings"] ||
         [url.path isEqual:@"/oauth/token"] || [url.path isEqual:@"/scrobble/pause"]);
    if (!identifier.length || (!stremio && !trakt) || body.length > 2000000 ||
        (trakt && ![method isEqual:@"GET"] && ![method isEqual:@"POST"])) return;
    NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:url];
    request.HTTPMethod = stremio ? @"POST" : method;
    request.timeoutInterval = 20;
    [request setValue:@"application/json" forHTTPHeaderField:@"Content-Type"];
    if ([request.HTTPMethod isEqual:@"POST"]) request.HTTPBody = [body dataUsingEncoding:NSUTF8StringEncoding];
    if (trakt) {
        NSDictionary *headers = [payload[@"headers"] isKindOfClass:NSDictionary.class] ? payload[@"headers"] : @{};
        for (NSString *field in @[@"trakt-api-version", @"trakt-api-key", @"Authorization"]) {
            NSString *value = String(headers[field]);
            if (value.length && value.length <= 4096 &&
                [value rangeOfCharacterFromSet:NSCharacterSet.newlineCharacterSet].location == NSNotFound)
                [request setValue:value forHTTPHeaderField:field];
        }
    }
    [[[self accounts] dataTaskWithRequest:request completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        NSString *raw = data ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : @"";
        NSInteger status = [response isKindOfClass:NSHTTPURLResponse.class] ? [(NSHTTPURLResponse *)response statusCode] : 0;
        dispatch_async(dispatch_get_main_queue(), ^{
            [self send:@"__nativeReply" arguments:@[identifier, @(status), raw ?: @"", error.localizedDescription ?: @""]];
        });
    }] resume];
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task willPerformHTTPRedirection:(NSHTTPURLResponse *)response
        newRequest:(NSURLRequest *)request completionHandler:(void (^)(NSURLRequest *))completionHandler {
    completionHandler(nil);
}

- (NSDictionary *)media:(NSDictionary *)payload {
    return @{@"title": String(payload[@"title"]), @"format": String(payload[@"format"]),
             @"item": String(payload[@"item"]), @"video": String(payload[@"video"]),
             @"mediaType": String(payload[@"mediaType"]), @"poster": String(payload[@"poster"]),
             @"provider": String(payload[@"provider"]), @"owner": String(payload[@"owner"]),
             @"name": String(payload[@"name"]), @"year": String(payload[@"year"]),
             @"genres": String(payload[@"genres"]), @"description": String(payload[@"description"]),
             @"segments": String(payload[@"segments"])};
}

- (void)play:(NSDictionary *)payload {
    NSString *token = String(payload[@"token"]), *identifier = String(payload[@"id"]);
    NSDictionary *offline = identifier.length ? [self.downloads completed:identifier] : nil;
    NSDictionary *media = offline ?: [self media:payload];
    NSURL *url = identifier.length ? (offline ? [self.downloads fileFor:identifier] : nil) : HTTPSURL(payload[@"url"]);
    NSString *format = media[@"format"];
    UIViewController *root = self.window.rootViewController;
    if (!url ||
        ([format isEqual:@"mkv"] && ![payload[@"mkv"] isEqual:@YES])) {
        [self send:@"liteNativePlayback" arguments:@[token, @"failed", @0, @0]];
        return;
    }
    [self.player close];
    self.playerToken = token;
    double offset = Number(payload[@"offset"]);
    if (offline) {
        offset = Number(offline[@"offset"]);
        [self send:@"liteNativeOffline" arguments:@[token, offline]];
    }
    __block double lastOfflineSave = offset;
    __weak App *weakSelf = self;
    SLPlayer *player = [[SLPlayer alloc] initWithURL:url format:format title:media[@"title"] offset:offset
        report:^(NSString *event, double time, double duration) {
            App *self = weakSelf;
            [self batteryEvent:event token:token player:self.player];
            if ([self.playerToken isEqual:token] && ![event isEqual:@"ready"] && ![event isEqual:@"progress"]) {
                self.player = nil;
                self.playerToken = nil;
            }
            BOOL ended = [event isEqual:@"ended"];
            BOOL checkpoint = [event isEqual:@"progress"] && fabs(time - lastOfflineSave) >= 5;
            if (offline && (ended || (time > 0 && (checkpoint || [event isEqual:@"closed"])))) {
                lastOfflineSave = ended ? 0 : time;
                [self.downloads savePosition:lastOfflineSave identifier:identifier];
            }
            [self send:@"liteNativePlayback" arguments:@[token, event, @(time), @(duration)]];
        }];
    self.player = player;
    [root addChildViewController:player];
    player.view.frame = root.view.bounds;
    player.view.translatesAutoresizingMaskIntoConstraints = NO;
    [root.view insertSubview:player.view belowSubview:self.web];
    [NSLayoutConstraint activateConstraints:@[
        [player.view.topAnchor constraintEqualToAnchor:root.view.topAnchor],
        [player.view.bottomAnchor constraintEqualToAnchor:root.view.bottomAnchor],
        [player.view.leadingAnchor constraintEqualToAnchor:root.view.leadingAnchor],
        [player.view.trailingAnchor constraintEqualToAnchor:root.view.trailingAnchor]
    ]];
    [player didMoveToParentViewController:root];
    [player start];
}

- (void)dismissTrakt {
    UINavigationController *navigation = self.traktNavigation;
    self.traktWeb.navigationDelegate = nil;
    [self.traktWeb stopLoading];
    self.traktWeb = nil;
    self.traktNavigation = nil;
    [navigation dismissViewControllerAnimated:YES completion:nil];
}

- (void)cancelTrakt {
    [self dismissTrakt];
    [self send:@"liteTraktCallback" arguments:@[@""]];
}

- (void)connectTrakt:(NSURL *)url {
    if (![url.host isEqual:@"trakt.tv"] || ![url.path isEqual:@"/oauth/authorize"] ||
        self.traktNavigation || self.window.rootViewController.presentedViewController) return;
    WKWebViewConfiguration *configuration = [WKWebViewConfiguration new];
    configuration.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
    self.traktWeb = [[WKWebView alloc] initWithFrame:CGRectZero configuration:configuration];
    self.traktWeb.navigationDelegate = self;
    UIViewController *controller = [UIViewController new];
    controller.view = self.traktWeb;
    controller.title = @"Connect Trakt";
    controller.navigationItem.rightBarButtonItem =
        [[UIBarButtonItem alloc] initWithBarButtonSystemItem:UIBarButtonSystemItemDone
                                                     target:self action:@selector(cancelTrakt)];
    self.traktNavigation = [[UINavigationController alloc] initWithRootViewController:controller];
    self.traktNavigation.modalPresentationStyle = UIModalPresentationFullScreen;
    [self.window.rootViewController presentViewController:self.traktNavigation animated:YES completion:nil];
    [self.traktWeb loadRequest:[NSURLRequest requestWithURL:url]];
}

- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    if (message.webView != self.web || !message.frameInfo.isMainFrame ||
        ![self isShell:self.web.URL] || ![message.body isKindOfClass:NSDictionary.class]) return;
    NSDictionary *body = message.body;
    if ([message.name isEqual:@"stremioAPI"]) {
        [self accountRequest:body];
        return;
    }
    NSString *action = String(body[@"action"]);
    if ([action isEqual:@"batteryReport"]) {
        [self batteryReport];
    } else if ([action isEqual:@"batteryEnabled"]) {
        BOOL enabled = [body[@"enabled"] isEqual:@YES];
        [NSUserDefaults.standardUserDefaults setBool:enabled forKey:@"liteBatteryEnabled"];
        UIDevice.currentDevice.batteryMonitoringEnabled = enabled;
        if (!enabled) { self.batterySession = nil; self.batteryToken = nil; }
        [self batteryReport];
    } else if ([action isEqual:@"batteryClear"]) {
        [NSUserDefaults.standardUserDefaults removeObjectForKey:@"liteBatterySessions"];
        [self batteryReport];
    } else if ([action isEqual:@"batteryCopy"]) {
        NSString *report = String(body[@"report"]);
        if (report.length < 100000) UIPasteboard.generalPasteboard.string = report;
    } else if ([action isEqual:@"connectTrakt"]) {
        [self connectTrakt:HTTPSURL(body[@"url"])];
    } else if ([action isEqual:@"list"]) {
        [self.downloads sendSnapshot];
        [self.downloads refreshArtwork];
    } else if ([action isEqual:@"metadata"]) {
        [self.downloads updateMetadata:[self media:body] identifier:String(body[@"id"])];
    }
    else if ([action isEqual:@"play"]) [self play:body];
    else if ([action isEqual:@"control"]) {
        if (![self.playerToken isEqual:String(body[@"token"])]) return;
        NSString *command = String(body[@"command"]);
        if ([command isEqual:@"close"]) [self.player close];
        else if ([command isEqual:@"finish"]) [self.player finish:@"ended"];
        else if ([command isEqual:@"pause"]) [self.player setPlaybackPaused:YES];
        else if ([command isEqual:@"resume"]) { if (self.batterySession) self.batteryInterrupted = YES; [self.player setPlaybackPaused:NO]; }
        else if ([command isEqual:@"embeddedSubtitles"]) {
            [self send:@"liteNativeEmbeddedSubtitles" arguments:@[self.playerToken, [self.player embeddedSubtitleTracks] ?: @[]]];
        } else if ([command isEqual:@"selectEmbeddedSubtitle"] && [body[@"track"] isKindOfClass:NSNumber.class]) {
            [self.player selectEmbeddedSubtitle:[body[@"track"] integerValue]];
        } else if ([command isEqual:@"audioTracks"] || [command isEqual:@"selectAudioTrack"]) {
            if ([command isEqual:@"selectAudioTrack"] && [body[@"track"] isKindOfClass:NSNumber.class])
                [self.player selectAudioTrack:[body[@"track"] integerValue]];
            NSString *token = self.playerToken;
            [self.player loadAudioTracks:^(NSArray<NSDictionary *> *tracks) {
                if ([self.playerToken isEqual:token])
                    [self send:@"liteNativeAudioTracks" arguments:@[token, tracks]];
            }];
        } else if ([command isEqual:@"sampleAudio"]) {
            NSString *token = self.playerToken;
            NSString *request = String(body[@"request"]);
            [self.player sampleAudio:^(double start, NSArray<NSNumber *> *levels) {
                if (![self.playerToken isEqual:token]) return;
                [self send:@"liteNativeAudioSample" arguments:@[request, @(isfinite(start) ? start : 0), levels]];
            }];
        } else if ([command isEqual:@"cancelAudioSample"]) [self.player cancelAudioSample];
        else if ([command isEqual:@"seek"]) [self.player seekTo:Number(body[@"time"])];
    }
    else if ([action isEqual:@"add"]) {
        NSDictionary *media = [self media:body];
        NSURL *url = HTTPSURL(body[@"url"]);
        if (url && ([media[@"format"] isEqual:@"mp4"] ||
            ([media[@"format"] isEqual:@"mkv"] && [body[@"mkv"] isEqual:@YES])))
            [self.downloads add:media URL:url];
    } else {
        [self.downloads action:action identifier:String(body[@"id"])];
    }
}

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)navigation
        decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
    NSURL *url = navigation.request.URL;
    if (webView == self.traktWeb) {
        NSURL *secure = HTTPSURL(url.absoluteString);
        BOOL callback = [secure.host isEqual:@"piyushsolanki3000-debug.github.io"] &&
            [secure.path isEqual:@"/stremio-web/lite/index.html"] && navigation.targetFrame.isMainFrame;
        if (callback) {
            decisionHandler(WKNavigationActionPolicyCancel);
            [self dismissTrakt];
            [self send:@"liteTraktCallback" arguments:@[secure.query ?: @""]];
            return;
        }
        BOOL trakt = [secure.host isEqual:@"trakt.tv"] || [secure.host isEqual:@"www.trakt.tv"];
        decisionHandler(trakt ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
        return;
    }
    if ([self isShell:url] && navigation.targetFrame.isMainFrame) {
        decisionHandler(WKNavigationActionPolicyAllow);
        return;
    }
    if (navigation.targetFrame && !navigation.targetFrame.isMainFrame) {
        NSURL *secure = HTTPSURL(url.absoluteString);
        BOOL trailer = [secure.host isEqual:@"piyushsolanki3000-debug.github.io"] &&
            [secure.path isEqual:@"/stremio-web/lite/trailer.html"];
        BOOL embed = ([secure.host isEqual:@"www.youtube-nocookie.com"] ||
                      [secure.host isEqual:@"www.youtube.com"]) && [secure.path hasPrefix:@"/embed/"];
        if (trailer || embed) {
            decisionHandler(WKNavigationActionPolicyAllow);
            return;
        }
    }
    decisionHandler(WKNavigationActionPolicyCancel);
    if (navigation.navigationType == WKNavigationTypeLinkActivated && HTTPSURL(url.absoluteString))
        [UIApplication.sharedApplication openURL:url options:@{} completionHandler:nil];
}

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)options {
    UIDevice.currentDevice.batteryMonitoringEnabled = [self batteryEnabled];
    for (NSString *name in @[UIDeviceBatteryStateDidChangeNotification, UIApplicationDidEnterBackgroundNotification])
        [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(batteryChanged:) name:name object:nil];
    NSBundle *bundle = NSBundle.mainBundle;
    self.shellURL = [bundle URLForResource:@"index" withExtension:@"html" subdirectory:@"Lite"];
    self.accounts = [NSURLSession sessionWithConfiguration:NSURLSessionConfiguration.ephemeralSessionConfiguration delegate:self delegateQueue:nil];
    self.downloads = [SLDownloads new];
    __weak App *weakSelf = self;
    self.downloads.changed = ^(NSArray *items) { [weakSelf send:@"liteNativeDownloads" arguments:@[items]]; };

    self.window = [[UIWindow alloc] initWithFrame:UIScreen.mainScreen.bounds];
    UIViewController *root = [UIViewController new];
    root.view.backgroundColor = UIColor.blackColor;
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    config.allowsInlineMediaPlayback = YES;
    for (NSString *name in @[@"stremioAPI", @"stremioMedia"])
        [config.userContentController addScriptMessageHandler:self name:name];
    NSURL *bridge = [bundle URLForResource:@"account-bridge" withExtension:@"js"];
    NSString *source = [NSString stringWithContentsOfURL:bridge encoding:NSUTF8StringEncoding error:NULL];
    [config.userContentController addUserScript:[[WKUserScript alloc] initWithSource:source
        injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];

    self.web = [[WKWebView alloc] initWithFrame:CGRectZero configuration:config];
    self.web.navigationDelegate = self;
    self.web.translatesAutoresizingMaskIntoConstraints = NO;
    self.web.backgroundColor = UIColor.clearColor;
    self.web.scrollView.backgroundColor = UIColor.clearColor;
    self.web.opaque = NO;
    [root.view addSubview:self.web];
    UILayoutGuide *safe = root.view.safeAreaLayoutGuide;
    [NSLayoutConstraint activateConstraints:@[
        [self.web.topAnchor constraintEqualToAnchor:safe.topAnchor],
        [self.web.bottomAnchor constraintEqualToAnchor:safe.bottomAnchor],
        [self.web.leadingAnchor constraintEqualToAnchor:safe.leadingAnchor],
        [self.web.trailingAnchor constraintEqualToAnchor:safe.trailingAnchor]
    ]];
    self.window.rootViewController = root;
    [self.window makeKeyAndVisible];
    [self.web loadFileURL:self.shellURL allowingReadAccessToURL:[self.shellURL URLByDeletingLastPathComponent]];
    return YES;
}
@end

int main(int argc, char **argv) {
    @autoreleasepool {
        return UIApplicationMain(argc, argv, nil, NSStringFromClass(App.class));
    }
}
