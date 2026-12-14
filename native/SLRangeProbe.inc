// Decline responses that ignore Range. The delegate also limits the body
// independently of the peer's declared Content-Length.
@interface SLRangeProbe : NSObject <NSURLSessionDataDelegate>
@property(nonatomic,strong) NSURLSession *session;
@property(nonatomic,strong) NSMutableData *prefix;
@property(nonatomic,copy) void (^completion)(SLContainer);
- (void)start:(NSURL *)url completion:(void (^)(SLContainer))completion;
- (void)cancel;
@end

@implementation SLRangeProbe
- (void)start:(NSURL *)url completion:(void (^)(SLContainer))completion {
    self.completion = completion;
    self.prefix = [NSMutableData data];
    NSURLSessionConfiguration *config = NSURLSessionConfiguration.ephemeralSessionConfiguration;
    config.timeoutIntervalForRequest = 1.5;
    config.timeoutIntervalForResource = 1.5;
    self.session = [NSURLSession sessionWithConfiguration:config delegate:self delegateQueue:NSOperationQueue.mainQueue];
    NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:url];
    [request setValue:@"bytes=0-63" forHTTPHeaderField:@"Range"];
    [request setValue:@"identity" forHTTPHeaderField:@"Accept-Encoding"];
    [[self.session dataTaskWithRequest:request] resume];
}
- (void)cancel {
    self.completion = nil;
    [self.session invalidateAndCancel];
    self.session = nil;
}
- (void)URLSession:(NSURLSession *)session dataTask:(NSURLSessionDataTask *)task
    didReceiveResponse:(NSURLResponse *)response completionHandler:(void (^)(NSURLSessionResponseDisposition))handler {
    NSHTTPURLResponse *http = [response isKindOfClass:NSHTTPURLResponse.class] ? (NSHTTPURLResponse *)response : nil;
    NSString *range = http.allHeaderFields[@"Content-Range"];
    BOOL firstBytes = http.statusCode == 206 && [range.lowercaseString hasPrefix:@"bytes 0-"];
    handler(firstBytes ? NSURLSessionResponseAllow : NSURLSessionResponseCancel);
}
- (void)URLSession:(NSURLSession *)session dataTask:(NSURLSessionDataTask *)task didReceiveData:(NSData *)data {
    NSUInteger size = MIN(data.length, 64-self.prefix.length);
    [self.prefix appendBytes:data.bytes length:size];
    if (self.prefix.length >= 64) [self finish];
}
- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task didCompleteWithError:(NSError *)error {
    [self finish];
}
- (void)finish {
    void (^completion)(SLContainer) = self.completion;
    SLContainer container = SLDetectContainer(self.prefix.bytes,self.prefix.length);
    [self cancel];
    if (completion) completion(container);
}
@end
