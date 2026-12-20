#import "SLPhoneTrailer.h"
#import <WebKit/WebKit.h>

@interface SLPhoneTrailer : UIViewController <WKNavigationDelegate>
@property(nonatomic,strong) WKWebView *web;
@property(nonatomic,copy) NSString *video;
@end

@implementation SLPhoneTrailer
- (void)viewDidLoad {
    [super viewDidLoad];
    self.overrideUserInterfaceStyle = UIUserInterfaceStyleDark;
    self.view.backgroundColor = [UIColor colorWithWhite:.07 alpha:1];
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    config.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
    config.allowsInlineMediaPlayback = YES;
    config.mediaTypesRequiringUserActionForPlayback = WKAudiovisualMediaTypeNone;
    config.preferences.elementFullscreenEnabled = YES;
    self.web = [[WKWebView alloc] initWithFrame:CGRectZero configuration:config];
    self.web.navigationDelegate = self;
    self.web.translatesAutoresizingMaskIntoConstraints = NO;
    self.web.layer.cornerRadius = 12;
    self.web.clipsToBounds = YES;
    self.web.opaque = NO;
    self.web.backgroundColor = UIColor.blackColor;
    UIButton *close = [UIButton buttonWithType:UIButtonTypeSystem];
    [close setImage:[UIImage systemImageNamed:@"xmark"] forState:UIControlStateNormal];
    close.tintColor = UIColor.whiteColor;
    close.accessibilityLabel = @"Close video";
    [close addTarget:self action:@selector(close) forControlEvents:UIControlEventTouchUpInside];
    close.translatesAutoresizingMaskIntoConstraints = NO;
    UILabel *heading = [UILabel new];
    heading.text = self.title;
    heading.textColor = UIColor.whiteColor;
    heading.font = [UIFont preferredFontForTextStyle:UIFontTextStyleHeadline];
    heading.translatesAutoresizingMaskIntoConstraints = NO;
    for (UIView *view in @[self.web,close,heading]) [self.view addSubview:view];
    UILayoutGuide *safe = self.view.safeAreaLayoutGuide;
    [NSLayoutConstraint activateConstraints:@[
        [close.trailingAnchor constraintEqualToAnchor:safe.trailingAnchor constant:-8],
        [close.topAnchor constraintEqualToAnchor:safe.topAnchor],
        [close.widthAnchor constraintEqualToConstant:44], [close.heightAnchor constraintEqualToConstant:44],
        [heading.leadingAnchor constraintEqualToAnchor:safe.leadingAnchor constant:16],
        [heading.trailingAnchor constraintLessThanOrEqualToAnchor:close.leadingAnchor constant:-8],
        [heading.centerYAnchor constraintEqualToAnchor:close.centerYAnchor],
        [self.web.leadingAnchor constraintEqualToAnchor:safe.leadingAnchor constant:12],
        [self.web.trailingAnchor constraintEqualToAnchor:safe.trailingAnchor constant:-12],
        [self.web.centerYAnchor constraintEqualToAnchor:safe.centerYAnchor],
        [self.web.heightAnchor constraintEqualToAnchor:self.web.widthAnchor multiplier:9.0/16.0]
    ]];
    NSURL *file = [NSBundle.mainBundle URLForResource:@"trailer" withExtension:@"html"];
    NSString *html = [NSString stringWithContentsOfURL:file encoding:NSUTF8StringEncoding error:NULL];
    NSString *origin = [NSString stringWithFormat:@"https://%@",NSBundle.mainBundle.bundleIdentifier.lowercaseString];
    html = [html stringByReplacingOccurrencesOfString:@"__APP_ORIGIN__" withString:origin];
    html = [html stringByReplacingOccurrencesOfString:@"__VIDEO_ID__" withString:self.video];
    if (html) [self.web loadHTMLString:html baseURL:[NSURL URLWithString:[origin stringByAppendingString:@"/"]]];
}
- (void)close {
    [self.web evaluateJavaScript:@"window.stopTrailer && window.stopTrailer()" completionHandler:nil];
    [self.web stopLoading];
    self.web.navigationDelegate = nil;
    [self.web removeFromSuperview];
    self.web = nil;
    [self dismissViewControllerAnimated:YES completion:nil];
}
- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)navigation
    decisionHandler:(void (^)(WKNavigationActionPolicy))decision {
    NSURL *url = navigation.request.URL;
    BOOL youtube = [url.scheme isEqual:@"https"] && [url.host isEqual:@"www.youtube.com"];
    if (youtube && [url.path isEqual:@"/watch"] && navigation.navigationType == WKNavigationTypeLinkActivated) {
        decision(WKNavigationActionPolicyCancel);
        [UIApplication.sharedApplication openURL:url options:@{} completionHandler:nil];
        return;
    }
    BOOL embed = youtube && [url.path hasPrefix:@"/embed/"] && navigation.targetFrame && !navigation.targetFrame.isMainFrame;
    BOOL base = [url.scheme isEqual:@"https"] && [url.host isEqual:NSBundle.mainBundle.bundleIdentifier.lowercaseString] && navigation.targetFrame.isMainFrame;
    decision(embed || base || [url.absoluteString isEqual:@"about:blank"] ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
@end

void SLPhoneShowTrailer(UIViewController *parent, NSString *video, NSString *title) {
    if (!parent || parent.presentedViewController || video.length != 11) return;
    NSCharacterSet *valid = [NSCharacterSet characterSetWithCharactersInString:@"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-"];
    if ([video rangeOfCharacterFromSet:valid.invertedSet].location != NSNotFound) return;
    SLPhoneTrailer *trailer = [SLPhoneTrailer new];
    trailer.video = video;
    trailer.title = title.length ? title : @"Video";
    trailer.modalPresentationStyle = UIModalPresentationFullScreen;
    [parent presentViewController:trailer animated:YES completion:nil];
}
