#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
@interface App : UIResponder <UIApplicationDelegate, WKScriptMessageHandler>
@property(nonatomic,strong) UIWindow *window;
@end
@implementation App
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
 if (![message.name isEqualToString:@"stremioAPI"] || !message.frameInfo.isMainFrame) return;
 WKSecurityOrigin *origin=message.frameInfo.securityOrigin;
 if (![origin.protocol isEqualToString:@"https"] || ![origin.host isEqualToString:@"piyushsolanki3000-debug.github.io"]) return;
 if (![message.body isKindOfClass:NSDictionary.class]) return;
 NSDictionary *b=message.body; NSString *rid=b[@"id"], *url=b[@"url"], *body=b[@"body"];
 if (![rid isKindOfClass:NSString.class] || ![url isKindOfClass:NSString.class] || ![body isKindOfClass:NSString.class]) return;
 NSURL *u=[NSURL URLWithString:url];
 if (![u.scheme isEqualToString:@"https"] || ![u.host isEqualToString:@"api.strem.io"] || ![u.path hasPrefix:@"/api/"] || u.user || u.password || u.port || body.length>2000000) return;
 NSMutableURLRequest *req=[NSMutableURLRequest requestWithURL:u]; req.HTTPMethod=@"POST"; req.timeoutInterval=20;
 [req setValue:@"application/json" forHTTPHeaderField:@"Content-Type"]; req.HTTPBody=[body dataUsingEncoding:NSUTF8StringEncoding];
 WKWebView *web=message.webView;
 [[[NSURLSession sharedSession] dataTaskWithRequest:req completionHandler:^(NSData *data, NSURLResponse *response, NSError *error){
 NSString *raw=data?[[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding]:@"";
 NSInteger status=[response isKindOfClass:NSHTTPURLResponse.class]?[(NSHTTPURLResponse *)response statusCode]:0;
 NSArray *args=@[rid,@(status),raw?:@"",error?error.localizedDescription:@""];
 NSData *json=[NSJSONSerialization dataWithJSONObject:args options:0 error:nil];
 NSString *arg=[[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding];
 dispatch_async(dispatch_get_main_queue(),^{if(arg && [web.URL.host isEqualToString:@"piyushsolanki3000-debug.github.io"]) [web evaluateJavaScript:[NSString stringWithFormat:@"window.__nativeReply && window.__nativeReply.apply(null,%@)",arg] completionHandler:nil];});
 }] resume];
}

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)options {
 self.window=[[UIWindow alloc] initWithFrame:UIScreen.mainScreen.bounds];
 UIViewController *vc=[UIViewController new]; vc.view.backgroundColor=UIColor.blackColor;
 WKWebViewConfiguration *config=[WKWebViewConfiguration new]; config.allowsInlineMediaPlayback=YES;
 NSString *bridge=@"(function(){var X=window.XMLHttpRequest,p={},n=0;window.__nativeReply=function(id,status,raw,error){var x=p[id];if(!x)return;delete p[id];x.status=status;x.responseText=raw;x.readyState=4;if(error){if(x.onerror)x.onerror();}else if(x.onload)x.onload();};function W(){this.real=new X();}W.prototype.open=function(m,u,a){this.native=m==='POST'&&/^https:\\/\\/api\\.strem\\.io\\/api\\//.test(u);this.url=u;if(!this.native)this.real.open(m,u,a);};W.prototype.setRequestHeader=function(k,v){if(!this.native)this.real.setRequestHeader(k,v);};W.prototype.send=function(b){var x=this;if(this.native){var id=String(++n);p[id]=x;window.webkit.messageHandlers.stremioAPI.postMessage({id:id,url:this.url,body:b});return;}var r=this.real;['onload','onerror','ontimeout','onreadystatechange','onprogress','onabort'].forEach(function(k){r[k]=function(e){if(x[k])x[k](e);};});r.timeout=this.timeout||0;if(this.responseType)r.responseType=this.responseType;r.send(b);};W.prototype.abort=function(){this.real.abort();};['status','responseText','readyState','response','statusText'].forEach(function(k){Object.defineProperty(W.prototype,k,{get:function(){return this.native?this['_'+k]:this.real[k];},set:function(v){this['_'+k]=v;}});});W.prototype.getResponseHeader=function(k){return this.native?null:this.real.getResponseHeader(k);};W.prototype.getAllResponseHeaders=function(){return this.native?'':this.real.getAllResponseHeaders();};window.XMLHttpRequest=W;})();";
 [config.userContentController addScriptMessageHandler:self name:@"stremioAPI"];
 [config.userContentController addUserScript:[[WKUserScript alloc] initWithSource:bridge injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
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
