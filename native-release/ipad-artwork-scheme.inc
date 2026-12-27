#import "PIArtwork.h"

static NSUInteger PixaSchemeStarts, PixaSchemeCoalesced, PixaSchemeCancelled, PixaSchemeFailures;

@interface PixaArtworkScheme : NSObject <WKURLSchemeHandler>
@property(nonatomic,strong) NSHashTable<id<WKURLSchemeTask>> *active;
@property(nonatomic,strong) NSMutableDictionary<NSString *, NSMutableArray<id<WKURLSchemeTask>> *> *pending;
@end

@implementation PixaArtworkScheme
- (instancetype)init {
    if ((self = [super init])) {
        _active = [NSHashTable hashTableWithOptions:NSPointerFunctionsObjectPointerPersonality];
        _pending = [NSMutableDictionary new];
    }
    return self;
}
- (void)webView:(WKWebView *)webView startURLSchemeTask:(id<WKURLSchemeTask>)task {
    PixaSchemeStarts++;
    [self.active addObject:task];
    NSURLComponents *url = [NSURLComponents componentsWithURL:task.request.URL resolvingAgainstBaseURL:NO];
    url.scheme = @"https";
    NSString *key = url.string;
    if (!key.length) {
        [self.active removeObject:task];
        [task didFailWithError:[NSError errorWithDomain:NSURLErrorDomain code:NSURLErrorBadURL userInfo:nil]];
        return;
    }
    if (self.pending[key]) {
        PixaSchemeCoalesced++;
        [self.pending[key] addObject:task];
        return;
    }
    self.pending[key] = [NSMutableArray arrayWithObject:task];
    PIArtworkBytes(key, ^(NSData *data, NSString *mime) {
        NSArray<id<WKURLSchemeTask>> *waiting = [self.pending[key] copy];
        [self.pending removeObjectForKey:key];
        for (id<WKURLSchemeTask> current in waiting) {
            if (![self.active containsObject:current]) continue;
            [self.active removeObject:current];
            if (!data.length) {
                PixaSchemeFailures++;
                [current didFailWithError:[NSError errorWithDomain:NSURLErrorDomain code:NSURLErrorResourceUnavailable userInfo:nil]];
                continue;
            }
            NSURLResponse *response = [[NSURLResponse alloc] initWithURL:current.request.URL MIMEType:mime
                expectedContentLength:(NSInteger)data.length textEncodingName:nil];
            [current didReceiveResponse:response];
            [current didReceiveData:data];
            [current didFinish];
        }
    });
}
- (void)webView:(WKWebView *)webView stopURLSchemeTask:(id<WKURLSchemeTask>)task {
    PixaSchemeCancelled++;
    [self.active removeObject:task];
}
@end
