#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
@interface App : UIResponder <UIApplicationDelegate>
@property(nonatomic,strong) UIWindow *window;
@end
@implementation App
- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)options {
 self.window=[[UIWindow alloc] initWithFrame:UIScreen.mainScreen.bounds];
 UIViewController *vc=[UIViewController new]; vc.view.backgroundColor=UIColor.blackColor;
 WKWebViewConfiguration *config=[WKWebViewConfiguration new]; config.allowsInlineMediaPlayback=YES;
 WKWebView *web=[[WKWebView alloc] initWithFrame:CGRectZero configuration:config];
 web.translatesAutoresizingMaskIntoConstraints=NO; web.backgroundColor=UIColor.blackColor; web.opaque=NO;
 [vc.view addSubview:web]; UILayoutGuide *safe=vc.view.safeAreaLayoutGuide;
 [NSLayoutConstraint activateConstraints:@[[web.topAnchor constraintEqualToAnchor:safe.topAnchor],[web.bottomAnchor constraintEqualToAnchor:safe.bottomAnchor],[web.leadingAnchor constraintEqualToAnchor:safe.leadingAnchor],[web.trailingAnchor constraintEqualToAnchor:safe.trailingAnchor]]];
 self.window.rootViewController=vc; [self.window makeKeyAndVisible];
 [web loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:@"https://piyushsolanki3000-debug.github.io/stremio-web/lite/"]]];
 return YES;
}
@end
int main(int argc,char **argv){@autoreleasepool{return UIApplicationMain(argc,argv,nil,NSStringFromClass(App.class));}}
