#import "PIArtwork.h"

@interface PIArtworkSessionGuard : NSObject <NSURLSessionTaskDelegate>
@end

@implementation PIArtworkSessionGuard
- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task
    willPerformHTTPRedirection:(NSHTTPURLResponse *)response newRequest:(NSURLRequest *)request
    completionHandler:(void (^)(NSURLRequest *))completionHandler {
    completionHandler(nil);
}
@end

void PIArtworkRequest(id value, void (^reply)(id, NSString *)) {
    NSString *input = [value isKindOfClass:NSString.class] ? value : @"";
    NSURL *url = input.length < 512 ? [NSURL URLWithString:input] : nil;
    if (![url.host.lowercaseString isEqual:@"image.tmdb.org"] ||
        ![url.scheme.lowercaseString isEqual:@"https"] || url.user || url.password ||
        url.query || url.fragment || (url.port && url.port.integerValue != 443) ||
        ![url.path hasPrefix:@"/t/p/"]) {
        reply(nil, @"Artwork URL unsupported.");
        return;
    }
    static NSURLSession *session;
    static NSURLCache *cache;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        cache = [[NSURLCache alloc] initWithMemoryCapacity:1024*1024 diskCapacity:48*1024*1024 diskPath:@"PIThumbsV1"];
        NSURLSessionConfiguration *config = NSURLSessionConfiguration.ephemeralSessionConfiguration;
        config.URLCache = cache;
        config.HTTPShouldSetCookies = NO;
        config.HTTPMaximumConnectionsPerHost = 3;
        config.timeoutIntervalForResource = 12;
        session = [NSURLSession sessionWithConfiguration:config delegate:[PIArtworkSessionGuard new] delegateQueue:nil];
    });
    NSURLRequest *request = [NSURLRequest requestWithURL:url cachePolicy:NSURLRequestReturnCacheDataElseLoad timeoutInterval:10];
    void (^complete)(NSData *, NSURLResponse *) = ^(NSData *data, NSURLResponse *response) {
        NSString *mime = response.MIMEType.lowercaseString;
        BOOL allowed = [@[@"image/jpeg",@"image/png",@"image/webp"] containsObject:mime ?: @""];
        NSString *encoded = allowed && data.length > 0 && data.length <= 600*1024 ?
            [NSString stringWithFormat:@"data:%@;base64,%@",mime,[data base64EncodedStringWithOptions:0]] : nil;
        dispatch_async(dispatch_get_main_queue(), ^{ reply(encoded, encoded ? @"" : @"Thumbnail unavailable."); });
    };
    NSCachedURLResponse *hit = [cache cachedResponseForRequest:request];
    if (hit) {
        dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{ complete(hit.data, hit.response); });
        return;
    }
    [[session dataTaskWithRequest:request completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        if (error || ![response isKindOfClass:NSHTTPURLResponse.class] || [(NSHTTPURLResponse *)response statusCode] != 200) {
            complete(nil,nil);
            return;
        }
        NSString *mime = response.MIMEType.lowercaseString;
        if (data.length > 0 && data.length <= 600*1024 &&
            [@[@"image/jpeg",@"image/png",@"image/webp"] containsObject:mime ?: @""]) {
            [cache storeCachedResponse:[[NSCachedURLResponse alloc] initWithResponse:response data:data] forRequest:request];
        }
        complete(data,response);
    }] resume];
}
