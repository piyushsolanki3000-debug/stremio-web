#import "PIArtwork.h"
#import <ImageIO/ImageIO.h>

@interface PIArtworkSessionGuard : NSObject <NSURLSessionDataDelegate>
@end

@implementation PIArtworkSessionGuard
- (void)URLSession:(NSURLSession *)session dataTask:(NSURLSessionDataTask *)task
    willCacheResponse:(NSCachedURLResponse *)response
    completionHandler:(void (^)(NSCachedURLResponse *))completionHandler {
    completionHandler(nil);
}
- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task
    willPerformHTTPRedirection:(NSHTTPURLResponse *)response newRequest:(NSURLRequest *)request
    completionHandler:(void (^)(NSURLRequest *))completionHandler {
    completionHandler(nil);
}
@end

static BOOL PIArtworkComplete(NSData *data, NSURLResponse *response) {
    if (data.length < 12 || data.length > 600*1024) return NO;
    NSString *mime = response.MIMEType.lowercaseString;
    if (![@[@"image/jpeg",@"image/png",@"image/webp"] containsObject:mime ?: @""]) return NO;
    const unsigned char *bytes = data.bytes;
    if ([mime isEqual:@"image/jpeg"] && (bytes[data.length-2]!=0xff || bytes[data.length-1]!=0xd9)) return NO;
    NSDictionary *options = @{(__bridge id)kCGImageSourceShouldCache:@NO};
    CGImageSourceRef source = CGImageSourceCreateWithData((__bridge CFDataRef)data,(__bridge CFDictionaryRef)options);
    if (!source) return NO;
    NSDictionary *properties = CFBridgingRelease(CGImageSourceCopyPropertiesAtIndex(source,0,NULL));
    NSUInteger width = [properties[(__bridge id)kCGImagePropertyPixelWidth] unsignedIntegerValue];
    NSUInteger height = [properties[(__bridge id)kCGImagePropertyPixelHeight] unsignedIntegerValue];
    BOOL complete = CGImageSourceGetStatus(source)==kCGImageStatusComplete &&
        CGImageSourceGetStatusAtIndex(source,0)==kCGImageStatusComplete &&
        width>0 && height>0 && width<=1600 && height<=2400;
    CFRelease(source);
    return complete;
}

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
    NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:url
        cachePolicy:NSURLRequestReloadIgnoringLocalCacheData timeoutInterval:10];
    [request setValue:@"image/jpeg,image/png" forHTTPHeaderField:@"Accept"];
    void (^complete)(NSData *, NSURLResponse *) = ^(NSData *data, NSURLResponse *response) {
        NSString *encoded = data.length ?
            [NSString stringWithFormat:@"data:%@;base64,%@",response.MIMEType.lowercaseString,[data base64EncodedStringWithOptions:0]] : nil;
        dispatch_async(dispatch_get_main_queue(), ^{ reply(encoded, encoded ? @"" : @"Thumbnail unavailable."); });
    };
    void (^fetch)(void) = ^{
        [[session dataTaskWithRequest:request completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
            if (error || ![response isKindOfClass:NSHTTPURLResponse.class] ||
                [(NSHTTPURLResponse *)response statusCode]!=200 || !PIArtworkComplete(data,response)) {
                [cache removeCachedResponseForRequest:request];
                complete(nil,nil);
                return;
            }
            [cache storeCachedResponse:[[NSCachedURLResponse alloc] initWithResponse:response data:data] forRequest:request];
            complete(data,response);
        }] resume];
    };
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
        NSCachedURLResponse *hit = [cache cachedResponseForRequest:request];
        if (hit && PIArtworkComplete(hit.data,hit.response)) {
            complete(hit.data,hit.response);
        } else {
            if (hit) [cache removeCachedResponseForRequest:request];
            fetch();
        }
    });
}
