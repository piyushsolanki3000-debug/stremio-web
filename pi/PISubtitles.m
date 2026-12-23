#import "PISubtitles.h"
#import "PIStore.h"

static BOOL DownloadHost(NSURL *url);
static BOOL APIHost(NSURL *url) {
    return [url.scheme.lowercaseString isEqual:@"https"] && !url.user && !url.password &&
        (!url.port || url.port.integerValue==443) &&
        [@[@"api.opensubtitles.com",@"vip-api.opensubtitles.com"] containsObject:url.host.lowercaseString ?: @""];
}
@interface PISubtitleRedirectGuard : NSObject <NSURLSessionTaskDelegate>
@end
@implementation PISubtitleRedirectGuard
- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task
    willPerformHTTPRedirection:(NSHTTPURLResponse *)response newRequest:(NSURLRequest *)request
    completionHandler:(void (^)(NSURLRequest *))completionHandler {
    NSURLRequest *original=task.originalRequest;
    if (task.countOfBytesReceived > 2*1024*1024 || [request.URL isEqual:response.URL]) {
        completionHandler(nil);return;
    }
    BOOL authenticated=[original valueForHTTPHeaderField:@"Api-Key"].length>0;
    if (!authenticated && [original.HTTPMethod isEqual:@"GET"] && DownloadHost(request.URL)) {
        // Build a new request so cookies and API headers cannot follow a file redirect.
        completionHandler([NSURLRequest requestWithURL:request.URL]);return;
    }
    if (authenticated && APIHost(request.URL) && APIHost(response.URL) &&
        [request.URL.host.lowercaseString isEqual:response.URL.host.lowercaseString] &&
        [[request.URL.path stringByTrimmingCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@"/"]]
         isEqual:[response.URL.path stringByTrimmingCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@"/"]]]) {
        NSMutableURLRequest *safe=[original mutableCopy];
        safe.URL=request.URL;completionHandler(safe);return;
    }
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
        else if(status>=300&&status<400)reason=[NSString stringWithFormat:@"OpenSubtitles %@ redirect was blocked (HTTP %ld).",raw?@"file download":request.URL.lastPathComponent,(long)status];
        else if(status<200||status>=300)reason=[NSString stringWithFormat:@"OpenSubtitles %@ failed (HTTP %ld).",raw?@"file download":request.URL.lastPathComponent,(long)status];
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
    if(![@[@"osSearch",@"osDownload",@"osTest",@"osLogin"] containsObject:action]){
        reply(nil,@"Unknown subtitle operation.");return;
    }
    PIDataRequest(@{@"action":@"subtitleGet"},^(id configuration,NSString *error){
        NSString *key=[configuration isKindOfClass:NSDictionary.class]?Text(configuration[@"key"]):@"";
        if(error.length||!SafeHeader(key)){reply(nil,@"Set an OpenSubtitles.com API key in Settings → Subtitles.");return;}
        NSDictionary *value=[message[@"value"] isKindOfClass:NSDictionary.class]?message[@"value"]:@{};
        BOOL download=[action isEqual:@"osDownload"], login=[action isEqual:@"osLogin"];
        NSString *path=login?@"login":download?@"download":@"subtitles";
        NSURL *base=[NSURL URLWithString:Text(configuration[@"base"])];
        NSString *root=!login&&APIHost(base)?[NSString stringWithFormat:@"https://%@",base.host]:@"https://api.opensubtitles.com";
        NSURLComponents *parts=[NSURLComponents componentsWithString:[NSString stringWithFormat:@"%@/api/v1/%@",root,path]];
        if(!download&&!login){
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
        [request setValue:@"StremioLitePI v0.6.0" forHTTPHeaderField:@"User-Agent"];
        [request setValue:@"application/json" forHTTPHeaderField:@"Accept"];
        NSString *token=Text(configuration[@"token"]);
        if(!login&&SafeHeader(token))[request setValue:[@"Bearer " stringByAppendingString:token] forHTTPHeaderField:@"Authorization"];
        if(login){
            NSString *user=Text(value[@"username"]),*password=Text(value[@"password"]);
            if(!user.length||user.length>250||!password.length||password.length>500){reply(nil,@"Enter a username and password.");return;}
            request.HTTPMethod=@"POST";
            [request setValue:@"application/json" forHTTPHeaderField:@"Content-Type"];
            request.HTTPBody=[NSJSONSerialization dataWithJSONObject:@{@"username":user,@"password":password} options:0 error:nil];
        }else if(download){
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
            if(login){
                NSString *savedToken=Text(result[@"token"]), *baseURL=Text(result[@"base_url"]);
                if(![baseURL containsString:@"://"])baseURL=[@"https://" stringByAppendingString:baseURL];
                NSURL *accountBase=[NSURL URLWithString:baseURL];
                if(!SafeHeader(savedToken)){reply(nil,@"OpenSubtitles did not issue a session token.");return;}
                NSDictionary *saved=@{@"key":key,@"token":savedToken,
                  @"base":APIHost(accountBase)?[NSString stringWithFormat:@"https://%@",accountBase.host]:@"https://api.opensubtitles.com"};
                PIDataRequest(@{@"action":@"subtitlePut",@"value":saved},^(id ok,NSString *storeError){reply(ok,storeError);});
                return;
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
