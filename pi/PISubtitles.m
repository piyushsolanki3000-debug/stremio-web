#import "PISubtitles.h"
#import "PIStore.h"

@interface PISubtitleRedirectGuard : NSObject <NSURLSessionTaskDelegate>
@end
@implementation PISubtitleRedirectGuard
- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task
    willPerformHTTPRedirection:(NSHTTPURLResponse *)response newRequest:(NSURLRequest *)request
    completionHandler:(void (^)(NSURLRequest *))completionHandler {
    // Prevent a redirected request from forwarding the key.
    completionHandler(nil);
}
@end

static NSString *Text(id value) {return [value isKindOfClass:NSString.class]?value:@"";}
static BOOL SafeHeader(NSString *value) {
    return value.length && value.length<=4096 &&
        [value rangeOfCharacterFromSet:NSCharacterSet.newlineCharacterSet].location==NSNotFound;
}
static BOOL DownloadHost(NSURL *url) {
    NSString *host=url.host.lowercaseString;
    return [url.scheme.lowercaseString isEqual:@"https"] && !url.user && !url.password &&
        (!url.port || url.port.integerValue==443) &&
        ([host isEqual:@"opensubtitles.com"] || [host hasSuffix:@".opensubtitles.com"] ||
         [host isEqual:@"opensubtitles.org"] || [host hasSuffix:@".opensubtitles.org"]);
}
static NSURLSession *SubtitleSession(void) {
    static NSURLSession *session;
    static dispatch_once_t once;
    dispatch_once(&once,^{
        NSURLSessionConfiguration *config=NSURLSessionConfiguration.ephemeralSessionConfiguration;
        config.timeoutIntervalForRequest=12;
        config.timeoutIntervalForResource=20;
        config.HTTPMaximumConnectionsPerHost=2;
        config.HTTPShouldSetCookies=NO;
        session=[NSURLSession sessionWithConfiguration:config delegate:[PISubtitleRedirectGuard new] delegateQueue:nil];
    });
    return session;
}
static void Send(NSURLRequest *request, BOOL raw, void (^callback)(id,NSString *)) {
    [[SubtitleSession() dataTaskWithRequest:request completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
        NSInteger status=[response isKindOfClass:NSHTTPURLResponse.class]?[(NSHTTPURLResponse *)response statusCode]:0;
        id result=nil;
        NSString *reason=nil;
        if(error)reason=@"Subtitle service unavailable. Check the connection.";
        else if(status==401||status==403)reason=@"OpenSubtitles rejected the API credentials or account access.";
        else if(status==406||status==429)reason=@"OpenSubtitles quota or request limit reached.";
        else if(status<200||status>=300)reason=[NSString stringWithFormat:@"Subtitle request failed (HTTP %ld).",(long)status];
        else if(data.length>2*1024*1024)reason=@"Subtitle response exceeds the size limit.";
        else if(raw){
            result=[[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
            if(!result)result=[[NSString alloc] initWithData:data encoding:NSWindowsCP1252StringEncoding];
        }else if(data.length)result=[NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
        dispatch_async(dispatch_get_main_queue(),^{callback(result,reason?: (result?nil:@"Invalid subtitle response."));});
    }] resume];
}
void PISubtitleRequest(NSDictionary *message, void (^reply)(id,NSString *)) {
    NSString *action=Text(message[@"action"]);
    if(![@[@"osSearch",@"osDownload",@"osTest"] containsObject:action]){
        reply(nil,@"Unknown subtitle operation.");return;
    }
    PIDataRequest(@{@"action":@"subtitleGet"},^(id configuration,NSString *error){
        NSString *key=[configuration isKindOfClass:NSDictionary.class]?Text(configuration[@"key"]):@"";
        if(error.length||!SafeHeader(key)){reply(nil,@"Set an OpenSubtitles.com API key in Settings → Subtitles.");return;}
        NSDictionary *value=[message[@"value"] isKindOfClass:NSDictionary.class]?message[@"value"]:@{};
        BOOL download=[action isEqual:@"osDownload"];
        NSString *path=download?@"download":@"subtitles";
        NSURLComponents *parts=[NSURLComponents componentsWithString:[@"https://api.opensubtitles.com/api/v1/" stringByAppendingString:path]];
        if(!download){
            NSMutableArray *query=[NSMutableArray array];
            for(NSString *name in @[@"imdb_id",@"tmdb_id",@"parent_imdb_id",@"parent_tmdb_id",@"query",@"year",@"season_number",@"episode_number",@"languages",@"moviehash",@"type"]){
                NSString *entry=Text(value[name]);
                if(entry.length&&entry.length<=160)[query addObject:[NSURLQueryItem queryItemWithName:name value:entry]];
            }
            if([action isEqual:@"osTest"])[query addObject:[NSURLQueryItem queryItemWithName:@"imdb_id" value:@"1375666"]];
            parts.queryItems=query;
        }
        NSMutableURLRequest *request=[NSMutableURLRequest requestWithURL:parts.URL];
        [request setValue:key forHTTPHeaderField:@"Api-Key"];
        [request setValue:@"Stremio Lite PI v0.6.0" forHTTPHeaderField:@"User-Agent"];
        [request setValue:@"application/json" forHTTPHeaderField:@"Accept"];
        if(download){
            NSNumber *file=[value[@"id"] isKindOfClass:NSNumber.class]?value[@"id"]:nil;
            if(file.longLongValue<=0){reply(nil,@"Invalid subtitle file.");return;}
            request.HTTPMethod=@"POST";
            [request setValue:@"application/json" forHTTPHeaderField:@"Content-Type"];
            request.HTTPBody=[NSJSONSerialization dataWithJSONObject:@{@"file_id":file,@"sub_format":@"srt"} options:0 error:nil];
        }
        Send(request,NO,^(id result,NSString *failure){
            if(failure||![result isKindOfClass:NSDictionary.class]){
                reply(nil,failure?:@"Invalid subtitle response.");return;
            }
            if(!download){reply(result,nil);return;}
            NSURL *link=[NSURL URLWithString:Text(result[@"link"])];
            if(!DownloadHost(link)){reply(nil,@"OpenSubtitles did not return a supported secure download link.");return;}
            NSNumber *remaining=[result[@"remaining"] isKindOfClass:NSNumber.class]?result[@"remaining"]:nil;
            Send([NSURLRequest requestWithURL:link],YES,^(id text,NSString *downloadError){
                reply(text?@{@"text":text,@"remaining":remaining?:NSNull.null}:nil,downloadError);
            });
        });
    });
}
