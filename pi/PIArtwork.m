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

static NSURLCache *PIMacCache;
static NSURLSession *PIMacArtworkSession;
static NSUInteger PIMacDiskHits, PIMacDownloads, PIMacSamples, PIMacCacheGeneration;
static double PIMacTotalMs;

static void PIMacPrepareCache(void) {
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        NSURL *directory = [NSFileManager.defaultManager URLForDirectory:NSCachesDirectory
            inDomain:NSUserDomainMask appropriateForURL:nil create:YES error:NULL];
        directory = [directory URLByAppendingPathComponent:NSBundle.mainBundle.bundleIdentifier isDirectory:YES];
        directory = [directory URLByAppendingPathComponent:@"PosterCache-v1" isDirectory:YES];
        PIMacCache = [[NSURLCache alloc] initWithMemoryCapacity:1024*1024
            diskCapacity:250*1024*1024 directoryURL:directory];
        NSURLSessionConfiguration *config = NSURLSessionConfiguration.ephemeralSessionConfiguration;
        config.URLCache=PIMacCache;
        config.HTTPShouldSetCookies=NO;
        config.HTTPMaximumConnectionsPerHost=3;
        config.timeoutIntervalForResource=12;
        PIMacArtworkSession=[NSURLSession sessionWithConfiguration:config
            delegate:[PIArtworkSessionGuard new] delegateQueue:nil];
    });
}

void PIMacArtworkControl(NSString *action, void (^reply)(id,NSString *)) {
    PIMacPrepareCache();
    NSDictionary *stats;
    @synchronized(PIMacCache) {
        if ([action isEqual:@"artworkClear"]) {
            PIMacCacheGeneration++;
            [PIMacCache removeAllCachedResponses];
            PIMacDiskHits=PIMacDownloads=PIMacSamples=0;
            PIMacTotalMs=0;
        }
        stats=@{@"diskHits":@(PIMacDiskHits),@"downloads":@(PIMacDownloads),
            @"bytes":@(PIMacCache.currentDiskUsage),@"averageMs":@(PIMacSamples?(NSUInteger)(PIMacTotalMs/PIMacSamples):0)};
    }
    reply(stats, @"");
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
    PIMacPrepareCache();
    NSURLCache *cache=PIMacCache;
    NSURLSession *session=PIMacArtworkSession;
    NSTimeInterval start=NSProcessInfo.processInfo.systemUptime;
    NSUInteger generation;
    @synchronized(cache) { generation=PIMacCacheGeneration; }
    NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:url
        cachePolicy:NSURLRequestReloadIgnoringLocalCacheData timeoutInterval:10];
    [request setValue:@"image/jpeg,image/png" forHTTPHeaderField:@"Accept"];
    void (^complete)(NSData *, NSURLResponse *) = ^(NSData *data, NSURLResponse *response) {
        if (data.length) @synchronized(cache) {
            if (generation==PIMacCacheGeneration) {
                PIMacSamples++;
                PIMacTotalMs+=(NSProcessInfo.processInfo.systemUptime-start)*1000;
            }
        }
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
            @synchronized(cache) {
                if (generation==PIMacCacheGeneration) {
                    PIMacDownloads++;
                    [cache storeCachedResponse:[[NSCachedURLResponse alloc] initWithResponse:response data:data] forRequest:request];
                }
            }
            complete(data,response);
        }] resume];
    };
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
        NSCachedURLResponse *hit = [cache cachedResponseForRequest:request];
        if (hit && PIArtworkComplete(hit.data,hit.response)) {
            @synchronized(cache) { if (generation==PIMacCacheGeneration) PIMacDiskHits++; }
            complete(hit.data,hit.response);
        } else {
            if (hit) [cache removeCachedResponseForRequest:request];
            fetch();
        }
    });
}
