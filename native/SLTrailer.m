#import "SLTrailer.h"
#import <WebKit/WebKit.h>
#import <CoreFoundation/CoreFoundation.h>

static NSString *const SLTrailerDiagnosticKey = @"liteTrailerDiagnostic";
static NSString *const SLTrailerConfigKey = @"liteTrailerConfiguration";
static NSString *const SLTrailerLastSuccess = @"liteTrailerLastSuccess";
static NSString *const SLTrailerEndpoint = @"https://raw.githubusercontent.com/piyushsolanki3000-debug/stremio-web/ipad-trailer-config/trailer-config.json";

NSString *SLTrailerReport(void) {
    NSDictionary *details = [NSUserDefaults.standardUserDefaults dictionaryForKey:SLTrailerDiagnosticKey];
    NSMutableArray *lines = [NSMutableArray array];
    for (NSString *key in @[@"Video ID",@"Method",@"Application referrer",@"Initialization",@"Network",
                            @"YouTube error",@"Timed out",@"Playback started",@"Fallback",@"Configuration"]) {
        [lines addObject:[NSString stringWithFormat:@"%@: %@",key,details[key] ?: @"Unavailable"]];
    }
    [lines addObject:[NSString stringWithFormat:@"Last successful playback: %@",
                      [NSUserDefaults.standardUserDefaults stringForKey:SLTrailerLastSuccess] ?: @"Unavailable"]];
    return [lines componentsJoinedByString:@"\n"];
}

static NSDictionary *SLValidateTrailerConfig(id value) {
    if (![value isKindOfClass:NSDictionary.class] || [value count] != 4) return nil;
    NSDictionary *config = value;
    NSNumber *version = config[@"version"], *timeout = config[@"timeout"];
    if (![version isKindOfClass:NSNumber.class] || CFGetTypeID((__bridge CFTypeRef)version)==CFBooleanGetTypeID() ||
        version.doubleValue != 1.0 || ![timeout isKindOfClass:NSNumber.class] ||
        timeout.doubleValue < 10 || timeout.doubleValue > 25 || timeout.doubleValue != timeout.integerValue) return nil;
    for (NSString *key in @[@"retryDirect",@"external"]) {
        id flag = config[key];
        if (![flag isKindOfClass:NSNumber.class] || CFGetTypeID((__bridge CFTypeRef)flag)!=CFBooleanGetTypeID()) return nil;
    }
    return config;
}

static NSDictionary *SLTrailerConfiguration(void) {
    NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
    NSDictionary *cached = SLValidateTrailerConfig([defaults dictionaryForKey:SLTrailerConfigKey]);
    NSTimeInterval now = NSDate.date.timeIntervalSince1970;
    if (now - [defaults doubleForKey:@"liteTrailerConfigChecked"] >= 86400) {
        [defaults setDouble:now forKey:@"liteTrailerConfigChecked"];
        NSURLRequest *request = [NSURLRequest requestWithURL:[NSURL URLWithString:SLTrailerEndpoint]
            cachePolicy:NSURLRequestReloadIgnoringLocalCacheData timeoutInterval:8];
        [[[NSURLSession sharedSession] dataTaskWithRequest:request completionHandler:
          ^(NSData *data, NSURLResponse *response, NSError *error) {
            if (error || ![response.URL.absoluteString isEqual:SLTrailerEndpoint] ||
                ![response isKindOfClass:NSHTTPURLResponse.class] || [(NSHTTPURLResponse *)response statusCode] != 200 ||
                !data.length || data.length > 2048) return;
            NSDictionary *valid = SLValidateTrailerConfig([NSJSONSerialization JSONObjectWithData:data options:0 error:NULL]);
            if (valid) [defaults setObject:valid forKey:SLTrailerConfigKey];
        }] resume];
    }
    if (cached) return cached;
    NSURL *file = [NSBundle.mainBundle URLForResource:@"trailer-config" withExtension:@"json"];
    NSData *data = file ? [NSData dataWithContentsOfURL:file] : nil;
    NSDictionary *bundled = data ? SLValidateTrailerConfig([NSJSONSerialization JSONObjectWithData:data options:0 error:NULL]) : nil;
    return bundled ?: @{@"version":@1,@"timeout":@15,@"retryDirect":@YES,@"external":@YES};
}

@interface SLIpadTrailer : UIViewController <WKNavigationDelegate, WKScriptMessageHandler>
@property(nonatomic,strong) WKWebView *web;
@property(nonatomic,strong) NSTimer *deadline;
@property(nonatomic,strong) NSTimer *directClock;
@property(nonatomic,strong) UILabel *status;
@property(nonatomic,strong) UIStackView *fallback;
@property(nonatomic,strong) NSDictionary *config;
@property(nonatomic,strong) NSMutableDictionary *details;
@property(nonatomic,copy) NSString *video;
@property(nonatomic,copy) NSString *origin;
@property BOOL direct, closing, verifying, started;
@property NSUInteger checks;
@property double lastTime;
@end

@implementation SLIpadTrailer
- (void)viewDidLoad {
    [super viewDidLoad];
    self.view.backgroundColor = UIColor.blackColor;
    self.origin = [NSString stringWithFormat:@"https://%@",NSBundle.mainBundle.bundleIdentifier.lowercaseString];
    self.config = SLTrailerConfiguration();
    self.details = [@{@"Video ID":self.video,@"Application referrer":self.origin,@"Configuration":self.config[@"version"],
                      @"Playback started":@"No",@"Timed out":@"No"} mutableCopy];
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    config.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
    config.allowsInlineMediaPlayback = YES;
    config.mediaTypesRequiringUserActionForPlayback = WKAudiovisualMediaTypeNone;
    [config.userContentController addScriptMessageHandler:self name:@"trailer"];
    self.web = [[WKWebView alloc] initWithFrame:CGRectZero configuration:config];
    self.web.navigationDelegate = self;

    UIButton *close = [self button:@"×" action:@selector(close)];
    close.accessibilityLabel = @"Close trailer";
    UILabel *title = [UILabel new];
    title.text = self.title;
    title.textColor = UIColor.whiteColor;
    UILabel *status = [UILabel new];
    status.textColor = UIColor.lightGrayColor;
    status.numberOfLines = 0;
    self.status = status;
    self.fallback = [[UIStackView alloc] initWithArrangedSubviews:@[
        [self button:@"Open in YouTube" action:@selector(openLink)],
        [self button:@"Copy link" action:@selector(copyLink)]
    ]];
    self.fallback.spacing = 20;
    self.fallback.arrangedSubviews.firstObject.hidden = ![self.config[@"external"] boolValue];
    self.fallback.hidden = YES;
    UIStackView *header = [[UIStackView alloc] initWithArrangedSubviews:@[title,close]];
    header.alignment = UIStackViewAlignmentCenter;
    [close.widthAnchor constraintEqualToConstant:44].active = YES;
    [close.heightAnchor constraintEqualToConstant:44].active = YES;
    UIStackView *stack = [[UIStackView alloc] initWithArrangedSubviews:@[header,self.web,status,self.fallback]];
    stack.axis = UILayoutConstraintAxisVertical;
    stack.spacing = 8;
    stack.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:stack];
    UILayoutGuide *safe = self.view.safeAreaLayoutGuide;
    [NSLayoutConstraint activateConstraints:@[
        [stack.topAnchor constraintEqualToAnchor:safe.topAnchor constant:10],
        [stack.leadingAnchor constraintEqualToAnchor:safe.leadingAnchor constant:16],
        [stack.trailingAnchor constraintEqualToAnchor:safe.trailingAnchor constant:-16],
        [stack.bottomAnchor constraintEqualToAnchor:safe.bottomAnchor constant:-10]
    ]];
    [self loadTrailer];
}

- (UIButton *)button:(NSString *)title action:(SEL)action {
    UIButton *button = [UIButton buttonWithType:UIButtonTypeSystem];
    [button setTitle:title forState:UIControlStateNormal];
    [button addTarget:self action:action forControlEvents:UIControlEventTouchUpInside];
    return button;
}

- (void)record { [NSUserDefaults.standardUserDefaults setObject:self.details forKey:SLTrailerDiagnosticKey]; }

- (void)loadTrailer {
    self.details[@"Method"] = self.direct ? @"Direct embed with Referer" : @"IFrame API with HTTPS base URL";
    self.details[@"Initialization"] = @"Loading";
    self.details[@"Network"] = @"Request pending";
    self.status.text = @"Loading YouTube video…";
    [self record];
    [self.deadline invalidate];
    __weak typeof(self) weakSelf = self;
    self.deadline = [NSTimer scheduledTimerWithTimeInterval:[self.config[@"timeout"] doubleValue] repeats:NO block:^(NSTimer *timer){
        SLIpadTrailer *view = weakSelf;
        if (!view) return;
        view.details[@"Timed out"] = @"Yes";
        [view failed:@"YouTube did not start in time on this device." recoverable:YES];
    }];
    if (self.direct) {
        NSString *url = [NSString stringWithFormat:@"https://www.youtube.com/embed/%@?autoplay=1&playsinline=1&fs=1",self.video];
        NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:[NSURL URLWithString:url]];
        [request setValue:self.origin forHTTPHeaderField:@"Referer"];
        [self.web loadRequest:request];
    } else {
        NSURL *file = [NSBundle.mainBundle URLForResource:@"trailer-player" withExtension:@"html"];
        NSString *html = file ? [NSString stringWithContentsOfURL:file encoding:NSUTF8StringEncoding error:NULL] : nil;
        if (!html.length) { [self failed:@"The embedded player page is unavailable." recoverable:YES]; return; }
        html = [html stringByReplacingOccurrencesOfString:@"__VIDEO__" withString:self.video];
        html = [html stringByReplacingOccurrencesOfString:@"__ORIGIN__" withString:self.origin];
        [self.web loadHTMLString:html baseURL:[NSURL URLWithString:[self.origin stringByAppendingString:@"/"]]];
    }
}

- (void)failed:(NSString *)message recoverable:(BOOL)recoverable {
    if (self.closing || self.started) return;
    [self.deadline invalidate];
    [self.directClock invalidate];
    self.details[@"Fallback"] = message;
    [self record];
    if (recoverable && !self.direct && [self.config[@"retryDirect"] boolValue]) {
        self.direct = YES;
        [self loadTrailer];
        return;
    }
    self.status.text = message;
    self.fallback.hidden = NO;
}

- (void)startedPlayback {
    if (self.started || self.closing) return;
    self.started = YES;
    [self.deadline invalidate];
    [self.directClock invalidate];
    self.status.text = @"";
    self.fallback.hidden = YES;
    self.details[@"Playback started"] = @"Yes";
    self.details[@"Initialization"] = @"Playback clock advanced";
    [NSUserDefaults.standardUserDefaults setObject:NSDate.date.description forKey:SLTrailerLastSuccess];
    [self record];
}

- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    if (self.direct || self.closing || message.webView != self.web || !message.frameInfo.isMainFrame ||
        ![message.frameInfo.securityOrigin.host isEqual:NSBundle.mainBundle.bundleIdentifier.lowercaseString] ||
        ![message.body isKindOfClass:NSDictionary.class]) return;
    NSString *event = message.body[@"event"];
    if ([event isEqual:@"playing"]) [self startedPlayback];
    else if ([event isEqual:@"ready"] || [event isEqual:@"tap"]) {
        self.details[@"Initialization"] = @"Player ready";
        self.status.text = @"Tap YouTube’s Play button if playback does not begin.";
        [self record];
        if ([event isEqual:@"tap"]) [self.deadline invalidate];
    } else if ([event isEqual:@"network"]) {
        self.details[@"Network"] = @"IFrame API script failed to load";
        [self failed:@"Could not load the YouTube player." recoverable:YES];
    } else if ([event isEqual:@"error"] && [message.body[@"value"] isKindOfClass:NSNumber.class]) {
        NSInteger code = [message.body[@"value"] integerValue];
        self.details[@"YouTube error"] = @(code);
        if (code == 100) [self failed:@"YouTube says this video is private or was removed." recoverable:NO];
        else if (code == 101 || code == 150) [self failed:@"YouTube declined embedded playback for this video." recoverable:NO];
        else if (code == 5) [self failed:@"YouTube reported a browser or media playback error." recoverable:NO];
        else [self failed:@"YouTube could not start the embedded player." recoverable:code == 153];
    }
}

- (void)webView:(WKWebView *)view didFinishNavigation:(WKNavigation *)navigation {
    self.details[@"Network"] = @"Player document loaded";
    [self record];
    if (!self.direct || self.directClock || self.started) return;
    self.status.text = @"Tap YouTube’s Play button if playback does not begin.";
    __weak typeof(self) weakSelf = self;
    self.directClock = [NSTimer scheduledTimerWithTimeInterval:1 repeats:YES block:^(NSTimer *timer){
        SLIpadTrailer *trailer = weakSelf;
        if (!trailer || trailer.closing || ++trailer.checks > 25) { [timer invalidate]; return; }
        if (trailer.verifying) return;
        trailer.verifying = YES;
        [trailer.web evaluateJavaScript:@"(function(){var v=document.querySelector('video');return v&&!v.paused?v.currentTime:-1;}())"
                     completionHandler:^(id value,NSError *error){
            trailer.verifying = NO;
            if (![value isKindOfClass:NSNumber.class] || trailer.closing) return;
            double time = [value doubleValue];
            if (time > 0 && trailer.lastTime > 0 && time > trailer.lastTime+.2) [trailer startedPlayback];
            trailer.lastTime = time;
        }];
    }];
}

- (void)webView:(WKWebView *)view didFailProvisionalNavigation:(WKNavigation *)navigation withError:(NSError *)error {
    if (error.code == NSURLErrorCancelled || self.closing) return;
    self.details[@"Network"] = [NSString stringWithFormat:@"Navigation failed (%ld)",(long)error.code];
    BOOL transient = error.code == NSURLErrorTimedOut || error.code == NSURLErrorNetworkConnectionLost;
    [self failed:@"Could not connect to YouTube. Check your connection and device date." recoverable:transient];
}

- (void)webView:(WKWebView *)view decidePolicyForNavigationAction:(WKNavigationAction *)action
    decisionHandler:(void (^)(WKNavigationActionPolicy))decision {
    NSURL *url = action.request.URL;
    BOOL secure = [url.scheme isEqual:@"https"];
    BOOL youtube = [url.host isEqual:@"www.youtube.com"] || [url.host isEqual:@"www.youtube-nocookie.com"];
    BOOL embed = secure && youtube && [url.path hasPrefix:@"/embed/"] && action.targetFrame &&
        (!action.targetFrame.isMainFrame || self.direct);
    BOOL base = secure && [url.host isEqual:NSBundle.mainBundle.bundleIdentifier.lowercaseString] && action.targetFrame.isMainFrame;
    decision(embed || base || [url.absoluteString isEqual:@"about:blank"] ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}

- (NSString *)watchLink { return [@"https://www.youtube.com/watch?v=" stringByAppendingString:self.video]; }
- (void)openLink { [UIApplication.sharedApplication openURL:[NSURL URLWithString:self.watchLink] options:@{} completionHandler:nil]; }
- (void)copyLink { UIPasteboard.generalPasteboard.string = self.watchLink; self.status.text = @"YouTube link copied."; }
- (void)close {
    self.closing = YES;
    [self.deadline invalidate];
    [self.directClock invalidate];
    [self.web evaluateJavaScript:@"window.stopTrailer && window.stopTrailer()" completionHandler:nil];
    [self.web.configuration.userContentController removeScriptMessageHandlerForName:@"trailer"];
    self.web.navigationDelegate = nil;
    [self.web stopLoading];
    [self.web removeFromSuperview];
    self.web = nil;
    [self dismissViewControllerAnimated:YES completion:nil];
}
@end

void SLShowTrailer(UIViewController *parent, NSString *video, NSString *title) {
    if (!parent || parent.presentedViewController || video.length != 11) return;
    NSCharacterSet *valid = [NSCharacterSet characterSetWithCharactersInString:@"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-"];
    if ([video rangeOfCharacterFromSet:valid.invertedSet].location != NSNotFound) return;
    SLIpadTrailer *controller = [SLIpadTrailer new];
    controller.video = video;
    controller.title = title.length ? title : @"Video";
    controller.modalPresentationStyle = UIModalPresentationFullScreen;
    [parent presentViewController:controller animated:YES completion:nil];
}
