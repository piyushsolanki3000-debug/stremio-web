#import "SLMacTrailer.h"
#import <WebKit/WebKit.h>

@interface SLMacTrailer () <WKNavigationDelegate, WKScriptMessageHandler>
@property NSWindow *sheet;
@property WKWebView *web;
@property id escapeMonitor;
@end

@implementation SLMacTrailer
- (void)showVideo:(NSString *)video title:(NSString *)title inWindow:(NSWindow *)parent {
    if (!parent || video.length != 11 || [video rangeOfCharacterFromSet:
        [[NSCharacterSet characterSetWithCharactersInString:@"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-"] invertedSet]].location != NSNotFound) return;
    [self close];
    if (parent.attachedSheet) return;
    NSURL *resource = [NSBundle.mainBundle URLForResource:@"mac-trailer" withExtension:@"html"];
    NSString *html = [NSString stringWithContentsOfURL:resource encoding:NSUTF8StringEncoding error:NULL];
    if (!html.length) return;
    NSString *identity = [NSString stringWithFormat:@"https://%@",NSBundle.mainBundle.bundleIdentifier.lowercaseString];
    html = [html stringByReplacingOccurrencesOfString:@"__APP_ORIGIN__" withString:identity];
    html = [html stringByReplacingOccurrencesOfString:@"__VIDEO_ID__" withString:video];
    CGFloat width = MAX(320,MIN(960,MIN(NSWidth(parent.contentView.bounds)-30,(NSHeight(parent.contentView.bounds)-92)*16/9)));
    self.sheet = [[NSWindow alloc] initWithContentRect:NSMakeRect(0,0,width,width*9/16+44)
        styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskFullSizeContentView
        backing:NSBackingStoreBuffered defer:NO];
    self.sheet.appearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
    self.sheet.titleVisibility = NSWindowTitleHidden;
    self.sheet.titlebarAppearsTransparent = YES;
    self.sheet.backgroundColor = [NSColor colorWithWhite:.08 alpha:1];
    NSView *content = self.sheet.contentView;
    WKWebViewConfiguration *configuration = [WKWebViewConfiguration new];
    configuration.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
    configuration.mediaTypesRequiringUserActionForPlayback = WKAudiovisualMediaTypeNone;
    configuration.preferences.elementFullscreenEnabled = YES;
    [configuration.userContentController addScriptMessageHandler:self name:@"trailer"];
    if ([NSProcessInfo.processInfo.arguments containsObject:@"--trailer-smoke"]) {
        NSString *observation = @"if (location.origin==='https://www.youtube.com' && location.pathname.startsWith('/embed/')) "
            "window.webkit.messageHandlers.trailer.postMessage({event:'identity',referrer:document.referrer})";
        [configuration.userContentController addUserScript:[[WKUserScript alloc] initWithSource:observation
            injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:NO]];
    }
    self.web = [[WKWebView alloc] initWithFrame:NSZeroRect configuration:configuration];
    self.web.navigationDelegate = self;
    self.web.translatesAutoresizingMaskIntoConstraints = NO;
    self.web.wantsLayer = YES;
    self.web.layer.cornerRadius = 10;
    self.web.layer.masksToBounds = YES;
    [content addSubview:self.web];
    NSTextField *heading = [NSTextField labelWithString:title.length ? title : @"Video"];
    heading.lineBreakMode = NSLineBreakByTruncatingTail;
    heading.font = [NSFont systemFontOfSize:14 weight:NSFontWeightSemibold];
    heading.translatesAutoresizingMaskIntoConstraints = NO;
    [content addSubview:heading];
    NSButton *close = [NSButton buttonWithImage:[NSImage imageWithSystemSymbolName:@"xmark"
        accessibilityDescription:@"Close video"] target:self action:@selector(close)];
    close.bordered = NO;
    close.toolTip = @"Close video (Escape)";
    close.translatesAutoresizingMaskIntoConstraints = NO;
    [content addSubview:close];
    [NSLayoutConstraint activateConstraints:@[
        [close.topAnchor constraintEqualToAnchor:content.topAnchor constant:7],
        [close.trailingAnchor constraintEqualToAnchor:content.trailingAnchor constant:-7],
        [close.widthAnchor constraintEqualToConstant:32], [close.heightAnchor constraintEqualToConstant:30],
        [heading.leadingAnchor constraintEqualToAnchor:content.leadingAnchor constant:14],
        [heading.centerYAnchor constraintEqualToAnchor:close.centerYAnchor],
        [heading.trailingAnchor constraintLessThanOrEqualToAnchor:close.leadingAnchor constant:-8],
        [self.web.topAnchor constraintEqualToAnchor:content.topAnchor constant:40],
        [self.web.leadingAnchor constraintEqualToAnchor:content.leadingAnchor constant:6],
        [self.web.trailingAnchor constraintEqualToAnchor:content.trailingAnchor constant:-6],
        [self.web.bottomAnchor constraintEqualToAnchor:content.bottomAnchor constant:-6]
    ]];
    __weak SLMacTrailer *weakSelf = self;
    self.escapeMonitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown handler:^NSEvent *(NSEvent *event) {
        SLMacTrailer *trailer = weakSelf;
        if (event.keyCode == 53 && event.window == trailer.sheet) {
            [trailer close];
            return nil;
        }
        return event;
    }];
    [parent beginSheet:self.sheet completionHandler:nil];
    [self.web loadHTMLString:html baseURL:[NSURL URLWithString:[identity stringByAppendingString:@"/"]]];
}

- (void)close {
    if (self.escapeMonitor) [NSEvent removeMonitor:self.escapeMonitor];
    self.escapeMonitor = nil;
    [self.web evaluateJavaScript:@"window.stopTrailer && window.stopTrailer()" completionHandler:nil];
    [self.web stopLoading];
    [self.web.configuration.userContentController removeScriptMessageHandlerForName:@"trailer"];
    self.web.navigationDelegate = nil;
    [self.web removeFromSuperview];
    self.web = nil;
    [self.sheet.sheetParent endSheet:self.sheet];
    [self.sheet orderOut:nil];
    self.sheet = nil;
}

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action
    decisionHandler:(void (^)(WKNavigationActionPolicy))decision {
    NSURL *url = action.request.URL;
    NSString *host = url.host.lowercaseString;
    BOOL secure = [url.scheme isEqual:@"https"];
    if (action.navigationType == WKNavigationTypeLinkActivated && secure && [host isEqual:@"www.youtube.com"]
        && [url.path isEqual:@"/watch"]) {
        decision(WKNavigationActionPolicyCancel);
        [NSWorkspace.sharedWorkspace openURL:url];
        return;
    }
    BOOL embed = action.targetFrame && !action.targetFrame.isMainFrame && secure &&
        [host isEqual:@"www.youtube.com"] && [url.path hasPrefix:@"/embed/"];
    BOOL document = (action.targetFrame.isMainFrame && [host isEqual:NSBundle.mainBundle.bundleIdentifier.lowercaseString] && secure)
        || [url.absoluteString isEqual:@"about:blank"];
    decision(embed || document ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}

- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    if (message.webView != self.web || ![message.body isKindOfClass:NSDictionary.class]) return;
    NSString *event = message.body[@"event"];
    if (!message.frameInfo.isMainFrame) {
        if ([NSProcessInfo.processInfo.arguments containsObject:@"--trailer-smoke"] &&
            [event isEqual:@"identity"] && [message.frameInfo.securityOrigin.host isEqual:@"www.youtube.com"]) {
            NSString *expected = [NSString stringWithFormat:@"https://%@/",NSBundle.mainBundle.bundleIdentifier.lowercaseString];
            NSLog(@"YouTube document received bundle referrer: %@",[message.body[@"referrer"] isEqual:expected] ? @"yes" : @"no");
        }
        return;
    }
    if ([NSProcessInfo.processInfo.arguments containsObject:@"--trailer-smoke"] &&
        ([event isEqual:@"playing"] || [event isEqual:@"error"])) {
        NSLog(@"YouTube trailer fixture: %@ %@",event,message.body[@"code"] ?: @"");
        [self close];
        exit([event isEqual:@"playing"] ? 0 : 13);
    }
}
@end
