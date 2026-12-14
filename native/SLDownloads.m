#import "SLDownloads.h"
#import <ImageIO/ImageIO.h>
#import <math.h>

@interface SLDownloads () <NSURLSessionDownloadDelegate>
@property(nonatomic,strong) NSMutableSet<NSString *> *artworkRequests;
@property(nonatomic,strong) NSURL *directory;
@property(nonatomic,strong) NSURLSession *session;
@property(nonatomic,strong) NSMutableArray<NSMutableDictionary *> *items;
@property(nonatomic,strong) NSMutableDictionary<NSString *, NSURLSessionDownloadTask *> *tasks;
@end

@implementation SLDownloads
- (instancetype)init {
    if ((self = [super init])) {
        NSFileManager *files = NSFileManager.defaultManager;
        NSURL *support = [files URLsForDirectory:NSApplicationSupportDirectory inDomains:NSUserDomainMask].firstObject;
        _directory = [support URLByAppendingPathComponent:@"Downloads" isDirectory:YES];
        [files createDirectoryAtURL:_directory withIntermediateDirectories:YES attributes:nil error:NULL];
        [_directory setResourceValue:@YES forKey:NSURLIsExcludedFromBackupKey error:NULL];
        _items = [NSMutableArray new];
        _tasks = [NSMutableDictionary new];
        _artworkRequests = [NSMutableSet new];
        NSArray *saved = [NSArray arrayWithContentsOfURL:[self metadataURL]];
        for (NSDictionary *entry in saved) {
            NSMutableDictionary *item = [entry mutableCopy];
            if ([item[@"state"] isEqual:@"downloading"] || [item[@"state"] isEqual:@"pausing"]) {
                item[@"state"] = @"paused";
                if (![self resumeData:item[@"id"]]) item[@"bytes"] = @0;
            }
            [_items addObject:item];
            if ([item[@"state"] isEqual:@"complete"]) {
                NSURL *localFile = [self fileFor:item[@"id"]];
                if (![files fileExistsAtPath:localFile.path]) {
                    item[@"state"] = @"failed";
                    item[@"bytes"] = @0;
                } else if (!item[@"downloadedAt"]) {
                    NSDate *modified = nil;
                    [localFile getResourceValue:&modified forKey:NSURLContentModificationDateKey error:NULL];
                    if (modified) item[@"downloadedAt"] = @(modified.timeIntervalSince1970);
                }
            }
        }
        _session = [NSURLSession sessionWithConfiguration:NSURLSessionConfiguration.defaultSessionConfiguration delegate:self delegateQueue:NSOperationQueue.mainQueue];
        [self startQueued];
    }
    return self;
}

- (NSURL *)metadataURL {
    return [self.directory URLByAppendingPathComponent:@"items.plist"];
}

- (NSURL *)fileFor:(NSString *)identifier {
    NSDictionary *item = [self item:identifier];
    NSString *suffix = [item[@"format"] isEqual:@"mkv"] ? @"mkv" : @"mp4";
    return [[self.directory URLByAppendingPathComponent:identifier] URLByAppendingPathExtension:suffix];
}

- (NSURL *)resumeURL:(NSString *)identifier {
    return [[self.directory URLByAppendingPathComponent:identifier] URLByAppendingPathExtension:@"resume"];
}

- (NSData *)resumeData:(NSString *)identifier {
    return [NSData dataWithContentsOfURL:[self resumeURL:identifier]];
}

- (NSMutableDictionary *)item:(NSString *)identifier {
    for (NSMutableDictionary *item in self.items)
        if ([item[@"id"] isEqual:identifier]) return item;
    return nil;
}

- (void)sendSnapshot {
    if (!self.changed) return;
    NSMutableArray *rows = [NSMutableArray new];
    for (NSDictionary *item in self.items) {
        NSMutableDictionary *row = [NSMutableDictionary new];
        for (NSString *key in @[@"id", @"title", @"format", @"state", @"bytes", @"total", @"error",
                                @"artwork", @"name", @"year", @"genres", @"description", @"mediaType", @"item", @"video", @"segments", @"saverEligible", @"downloadedAt", @"offset"]) {
            if (item[key]) row[key] = item[key];
        }
        [rows addObject:row];
    }
    self.changed(rows);
}

- (void)persist {
    [self.items writeToURL:[self metadataURL] atomically:YES];
}

- (void)commit {
    [self persist];
    [self sendSnapshot];
}

- (NSURL *)artworkURL:(NSDictionary *)item {
    NSURL *url = [NSURL URLWithString:item[@"poster"] ?: @""];
    if ([url.scheme.lowercaseString isEqual:@"https"] && url.host.length && !url.user && !url.password)
        return url;
    NSString *identifier = item[@"item"];
    if (identifier.length && [identifier rangeOfString:@"^tt[0-9]+$" options:NSRegularExpressionSearch].location != NSNotFound)
        return [NSURL URLWithString:[NSString stringWithFormat:@"https://images.metahub.space/poster/medium/%@/img", identifier]];
    return nil;
}

static NSString *ThumbnailDataURL(NSURL *location, NSURLResponse *response) {
    if (!location || ![response isKindOfClass:NSHTTPURLResponse.class] ||
        [(NSHTTPURLResponse *)response statusCode] != 200 ||
        ![response.URL.scheme.lowercaseString isEqual:@"https"]) return nil;
    NSNumber *size = nil;
    [location getResourceValue:&size forKey:NSURLFileSizeKey error:NULL];
    if (size.longLongValue <= 0 || size.longLongValue > 8 * 1024 * 1024) return nil;
    CGImageSourceRef source = CGImageSourceCreateWithURL((__bridge CFURLRef)location, NULL);
    if (!source) return nil;
    NSDictionary *options = @{(__bridge NSString *)kCGImageSourceCreateThumbnailFromImageAlways:@YES,
        (__bridge NSString *)kCGImageSourceCreateThumbnailWithTransform:@YES,
        (__bridge NSString *)kCGImageSourceThumbnailMaxPixelSize:@300};
    CGImageRef image = CGImageSourceCreateThumbnailAtIndex(source,0,(__bridge CFDictionaryRef)options);
    CFRelease(source);
    if (!image) return nil;
    NSMutableData *data = [NSMutableData new];
    CGImageDestinationRef jpeg = CGImageDestinationCreateWithData((__bridge CFMutableDataRef)data,CFSTR("public.jpeg"),1,NULL);
    BOOL saved = NO;
    if (jpeg) {
        CGImageDestinationAddImage(jpeg,image,(__bridge CFDictionaryRef)
            @{(__bridge NSString *)kCGImageDestinationLossyCompressionQuality:@0.72});
        saved = CGImageDestinationFinalize(jpeg);
        CFRelease(jpeg);
    }
    CGImageRelease(image);
    return saved ? [@"data:image/jpeg;base64," stringByAppendingString:[data base64EncodedStringWithOptions:0]] : nil;
}

- (void)fetchArtwork:(NSMutableDictionary *)item {
    if (item[@"artwork"]) return;
    NSURL *url = [self artworkURL:item];
    if (!url || [self.artworkRequests containsObject:url.absoluteString]) return;
    for (NSDictionary *existing in self.items) {
        if (existing[@"artwork"] && [[self artworkURL:existing] isEqual:url]) {
            item[@"artwork"] = existing[@"artwork"];
            [self commit];
            return;
        }
    }
    [self.artworkRequests addObject:url.absoluteString];
    NSURLRequest *request = [NSURLRequest requestWithURL:url cachePolicy:NSURLRequestUseProtocolCachePolicy timeoutInterval:15];
    [[NSURLSession.sharedSession downloadTaskWithRequest:request completionHandler:^(NSURL *location, NSURLResponse *response, NSError *error) {
        NSString *artwork = error ? nil : ThumbnailDataURL(location,response);
        dispatch_async(dispatch_get_main_queue(), ^{
            [self.artworkRequests removeObject:url.absoluteString];
            if (!artwork) return;
            BOOL changed = NO;
            for (NSMutableDictionary *candidate in self.items) {
                if (!candidate[@"artwork"] && [[self artworkURL:candidate] isEqual:url]) {
                    candidate[@"artwork"] = artwork;
                    changed = YES;
                }
            }
            if (changed) [self commit];
        });
    }] resume];
}

- (void)refreshArtwork {
    for (NSMutableDictionary *item in self.items) [self fetchArtwork:item];
}

- (void)updateMetadata:(NSDictionary *)media identifier:(NSString *)identifier {
    NSMutableDictionary *item = [self item:identifier];
    if (!item) return;
    BOOL ready = [item[@"name"] length] > 0;
    if (!ready) {
        for (NSString *key in @[@"name", @"year", @"genres", @"description", @"poster"]) {
            if ([media[key] length] && ![item[key] length]) item[key] = media[key];
        }
        [self commit];
    }
    [self fetchArtwork:item];
}

- (void)add:(NSDictionary *)media URL:(NSURL *)url {
    for (NSDictionary *existing in self.items) {
        if ([existing[@"url"] isEqual:url.absoluteString]) {
            [self sendSnapshot];
            return;
        }
    }
    NSMutableDictionary *item = [media mutableCopy];
    item[@"url"] = url.absoluteString;
    item[@"id"] = NSUUID.UUID.UUIDString;
    item[@"bytes"] = @0;
    item[@"total"] = @0;
    [self.items insertObject:item atIndex:0];
    [self enqueue:item];
    [self fetchArtwork:item];
}

- (void)enqueue:(NSMutableDictionary *)item {
    item[@"state"] = @"queued";
    [item removeObjectForKey:@"error"];
    [self commit];
    [self startQueued];
}

- (void)startQueued {
    for (NSMutableDictionary *item in self.items.reverseObjectEnumerator) {
        if (self.tasks.count >= 2) break;
        if ([item[@"state"] isEqual:@"queued"]) [self start:item];
    }
}

- (void)start:(NSMutableDictionary *)item {
    NSString *identifier = item[@"id"];
    NSData *data = [self resumeData:identifier];
    NSURLSessionDownloadTask *task = data.length ? [self.session downloadTaskWithResumeData:data] :
        [self.session downloadTaskWithURL:[NSURL URLWithString:item[@"url"]]];
    item[@"state"] = @"downloading";
    [item removeObjectForKey:@"error"];
    if (!data.length) {
        item[@"bytes"] = @0;
        item[@"total"] = @0;
    }
    task.taskDescription = identifier;
    self.tasks[identifier] = task;
    [self commit];
    [task resume];
}

- (void)action:(NSString *)action identifier:(NSString *)identifier {
    NSMutableDictionary *item = [self item:identifier];
    if (!item) return;
    NSString *state = item[@"state"];
    NSURLSessionDownloadTask *task = self.tasks[identifier];
    if ([action isEqual:@"pause"] && [state isEqual:@"downloading"] && task) {
        item[@"state"] = @"pausing";
        [self commit];
        [task cancelByProducingResumeData:^(NSData *data) {
            dispatch_async(dispatch_get_main_queue(), ^{
                if (self.tasks[identifier] != task || ![item[@"state"] isEqual:@"pausing"]) return;
                [self.tasks removeObjectForKey:identifier];
                item[@"state"] = @"paused";
                if (data.length) [data writeToURL:[self resumeURL:identifier] atomically:YES];
                else {
                    [NSFileManager.defaultManager removeItemAtURL:[self resumeURL:identifier] error:NULL];
                    item[@"bytes"] = @0;
                }
                [self commit];
                [self startQueued];
            });
        }];
    } else if ([action isEqual:@"resume"] && ([state isEqual:@"paused"] || [state isEqual:@"failed"])) {
        [self enqueue:item];
    } else if (([action isEqual:@"cancel"] && ![state isEqual:@"complete"]) ||
               ([action isEqual:@"delete"] && [state isEqual:@"complete"])) {
        [self.tasks removeObjectForKey:identifier];
        [task cancel];
        [NSFileManager.defaultManager removeItemAtURL:[self fileFor:identifier] error:NULL];
        [NSFileManager.defaultManager removeItemAtURL:[self resumeURL:identifier] error:NULL];
        [self.items removeObjectIdenticalTo:item];
        [self commit];
        [self startQueued];
    }
}

- (NSDictionary *)completed:(NSString *)identifier {
    NSDictionary *item = [self item:identifier];
    return [item[@"state"] isEqual:@"complete"] ? [item copy] : nil;
}

- (void)savePosition:(double)time identifier:(NSString *)identifier {
    NSMutableDictionary *item = [self item:identifier];
    if ([item[@"state"] isEqual:@"complete"] && isfinite(time) && time >= 0) {
        item[@"offset"] = @(time);
        [self persist];
    }
}

- (void)URLSession:(NSURLSession *)session downloadTask:(NSURLSessionDownloadTask *)task
     didWriteData:(int64_t)bytes totalBytesWritten:(int64_t)written totalBytesExpectedToWrite:(int64_t)total {
    NSString *identifier = task.taskDescription;
    if (!identifier || self.tasks[identifier] != task) return;
    NSMutableDictionary *item = [self item:identifier];
    if (![item[@"state"] isEqual:@"downloading"]) return;
    BOOL update = written - [item[@"bytes"] longLongValue] >= 524288 ||
        [item[@"total"] longLongValue] != MAX(0, total);
    if (update) {
        item[@"bytes"] = @(written);
        item[@"total"] = @(MAX(0, total));
        [self sendSnapshot];
    }
}

- (void)URLSession:(NSURLSession *)session downloadTask:(NSURLSessionDownloadTask *)task
    didFinishDownloadingToURL:(NSURL *)location {
    NSString *identifier = task.taskDescription;
    if (!identifier || self.tasks[identifier] != task) return;
    NSMutableDictionary *item = [self item:identifier];
    NSInteger status = [(NSHTTPURLResponse *)task.response statusCode];
    NSString *contentType = task.response.MIMEType.lowercaseString;
    NSNumber *size = nil;
    [location getResourceValue:&size forKey:NSURLFileSizeKey error:NULL];
    NSError *error = nil;
    if (status >= 200 && status < 300 && size.longLongValue > 0 &&
        ![contentType hasPrefix:@"text/"] && ![contentType containsString:@"json"] &&
        ![contentType containsString:@"mpegurl"] &&
        [NSFileManager.defaultManager moveItemAtURL:location toURL:[self fileFor:identifier] error:&error]) {
        item[@"state"] = @"complete";
        item[@"downloadedAt"] = @(NSDate.date.timeIntervalSince1970);
        item[@"bytes"] = size;
        item[@"total"] = size;
    } else {
        item[@"state"] = @"failed";
        item[@"error"] = error ? @"Could not save the file" : @"Server did not return a video file";
    }
    [self.tasks removeObjectForKey:identifier];
    [NSFileManager.defaultManager removeItemAtURL:[self resumeURL:identifier] error:NULL];
    [self commit];
    [self startQueued];
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task didCompleteWithError:(NSError *)error {
    NSString *identifier = task.taskDescription;
    if (!error || !identifier || self.tasks[identifier] != task) return;
    NSMutableDictionary *item = [self item:identifier];
    if ([item[@"state"] isEqual:@"pausing"]) return;
    NSData *data = error.userInfo[NSURLSessionDownloadTaskResumeData];
    if (data.length) [data writeToURL:[self resumeURL:identifier] atomically:YES];
    else [NSFileManager.defaultManager removeItemAtURL:[self resumeURL:identifier] error:NULL];
    [self.tasks removeObjectForKey:identifier];
    item[@"state"] = @"failed";
    item[@"error"] = @"Download interrupted";
    [self commit];
    [self startQueued];
}
@end
