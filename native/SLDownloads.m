#import "SLDownloads.h"
#import <math.h>

@interface SLDownloads () <NSURLSessionDownloadDelegate>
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
        NSArray *saved = [NSArray arrayWithContentsOfURL:[self metadataURL]];
        for (NSDictionary *entry in saved) {
            NSMutableDictionary *item = [entry mutableCopy];
            if ([item[@"state"] isEqual:@"downloading"] || [item[@"state"] isEqual:@"pausing"]) {
                item[@"state"] = @"paused";
                if (![self resumeData:item[@"id"]]) item[@"bytes"] = @0;
            }
            [_items addObject:item];
            if ([item[@"state"] isEqual:@"complete"] && ![files fileExistsAtPath:[self fileFor:item[@"id"]].path]) {
                item[@"state"] = @"failed";
                item[@"bytes"] = @0;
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
        [rows addObject:@{@"id": item[@"id"], @"title": item[@"title"],
                          @"format": item[@"format"], @"state": item[@"state"],
                          @"bytes": item[@"bytes"], @"total": item[@"total"],
                          @"error": item[@"error"] ?: @""}];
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
