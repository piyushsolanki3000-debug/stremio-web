// One bounded HTTPS range in flight. NSURLSession handles trust evaluation and
// authentication challenges using its default policy. FFmpeg only sees bytes.
#include "SLReadAhead.h"
@interface SLNativeRange : NSObject <NSURLSessionDataDelegate>
@property(nonatomic,strong) NSURL *url;
@property(nonatomic,strong) NSURLSession *session;
@property(nonatomic,strong) NSURLSessionDataTask *task;
@property(nonatomic,strong) dispatch_semaphore_t completed;
@property(nonatomic,strong) NSMutableData *window, *activeWindow;
@property(nonatomic) int64_t activeStart;
@property(nonatomic) NSUInteger requestCapacity, maxRequestedBytes, starvationWaits;
@property(nonatomic) double requestStarted, requestSeconds, starvationSeconds, lastRequestSeconds;
@property(nonatomic) BOOL ready, legacy, lowMemory;
@property(nonatomic,strong) id pressureObserver;
@property(nonatomic,copy) NSString *validator;
@property(nonatomic) int64_t position, start, length, expected;
@property(nonatomic) BOOL closed, valid;
@property(nonatomic) NSUInteger requests, retries, receivedBytes, peakBytes;
@property(nonatomic) double firstBytesAt;
- (instancetype)initWithURL:(NSURL *)url;
- (int)read:(uint8_t *)bytes capacity:(int)capacity;
- (int64_t)seek:(int64_t)offset whence:(int)whence;
- (void)close;
@end

@implementation SLNativeRange
- (instancetype)initWithURL:(NSURL *)url {
    if (!(self = [super init])) return nil;
    _url = url;
    _length = -1;
    _legacy = [NSUserDefaults.standardUserDefaults boolForKey:@"labLegacyMKVRanges"];
    _window = [NSMutableData data];
    _activeWindow = [NSMutableData data];
    __weak SLNativeRange *weakSelf = self;
    _pressureObserver = [NSNotificationCenter.defaultCenter addObserverForName:UIApplicationDidReceiveMemoryWarningNotification
        object:nil queue:nil usingBlock:^(NSNotification *note) {
        SLNativeRange *reader = weakSelf;
        if (reader) @synchronized (reader) { reader.lowMemory = YES; }
    }];
    NSURLSessionConfiguration *config = NSURLSessionConfiguration.ephemeralSessionConfiguration;
    config.URLCache = nil;
    config.requestCachePolicy = NSURLRequestReloadIgnoringLocalCacheData;
    config.timeoutIntervalForRequest = 8;
    config.timeoutIntervalForResource = 10;
    _session = [NSURLSession sessionWithConfiguration:config delegate:self delegateQueue:nil];
    return self;
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task
 willPerformHTTPRedirection:(NSHTTPURLResponse *)response newRequest:(NSURLRequest *)request
 completionHandler:(void (^)(NSURLRequest *))completion {
    @synchronized (self) {
        if (task != self.task || self.closed || ![request.URL.scheme.lowercaseString isEqual:@"https"]) {
            completion(nil);
            return;
        }
        NSMutableURLRequest *redirect = [request mutableCopy];
        [redirect setValue:[task.originalRequest valueForHTTPHeaderField:@"Range"] forHTTPHeaderField:@"Range"];
        [redirect setValue:@"identity" forHTTPHeaderField:@"Accept-Encoding"];
        [redirect setValue:self.validator forHTTPHeaderField:@"If-Range"];
        NSNumber *oldPort = response.URL.port ?: @443;
        NSNumber *newPort = request.URL.port ?: @443;
        if (![response.URL.host.lowercaseString isEqual:request.URL.host.lowercaseString] || ![oldPort isEqual:newPort]) {
            [redirect setValue:nil forHTTPHeaderField:@"Authorization"];
            [redirect setValue:nil forHTTPHeaderField:@"Cookie"];
        }
        completion(redirect);
    }
}

- (void)URLSession:(NSURLSession *)session dataTask:(NSURLSessionDataTask *)task
 didReceiveResponse:(NSURLResponse *)response completionHandler:(void (^)(NSURLSessionResponseDisposition))completion {
    @synchronized (self) {
        if (task != self.task || self.closed || ![response isKindOfClass:NSHTTPURLResponse.class]) {
            completion(NSURLSessionResponseCancel);
            return;
        }
        NSHTTPURLResponse *http = (NSHTTPURLResponse *)response;
        NSString *range = nil, *encoding = nil, *etag = nil;
        for (NSString *field in http.allHeaderFields) {
            NSString *name = field.lowercaseString;
            if ([name isEqual:@"content-range"]) range = http.allHeaderFields[field];
            if ([name isEqual:@"content-encoding"]) encoding = http.allHeaderFields[field];
            if ([name isEqual:@"etag"]) etag = http.allHeaderFields[field];
        }
        int64_t count = 0, total = 0;
        if (http.statusCode == 206 && (!encoding || [encoding.lowercaseString isEqual:@"identity"]) &&
            range.length <= 96 && SLParseRange(range.UTF8String, self.start, self.requestCapacity, &count, &total) &&
            (self.length < 0 || total == self.length) && (!self.validator || [self.validator isEqual:etag])) {
            if (!self.validator && [etag hasPrefix:@"\""]) self.validator = etag;
            self.length = total;
            self.expected = count;
            self.valid = YES;
            completion(NSURLSessionResponseAllow);
        } else {
            completion(NSURLSessionResponseCancel);
        }
    }
}

- (void)URLSession:(NSURLSession *)session dataTask:(NSURLSessionDataTask *)task didReceiveData:(NSData *)data {
    @synchronized (self) {
        if (task != self.task || self.closed || !self.valid) return;
        if (data.length > (NSUInteger)self.expected - self.window.length) {
            self.valid = NO;
            [task cancel];
            return;
        }
        if (!self.firstBytesAt) self.firstBytesAt = NSProcessInfo.processInfo.systemUptime;
        [self.window appendData:data];
        self.receivedBytes += data.length;
        self.peakBytes = MAX(self.peakBytes, self.window.length + self.activeWindow.length);
    }
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task didCompleteWithError:(NSError *)error {
    @synchronized (self) {
        if (task != self.task) return;
        self.valid = !error && self.valid && self.window.length == (NSUInteger)self.expected;
        self.ready = YES;
        self.lastRequestSeconds = NSProcessInfo.processInfo.systemUptime - self.requestStarted;
        self.requestSeconds += self.lastRequestSeconds;
        dispatch_semaphore_signal(self.completed);
    }
}

// Called under the reader lock. The delegate writes only the staging window.
- (BOOL)startAt:(int64_t)position capacity:(NSUInteger)capacity {
    if (self.closed || position < 0 || position > INT64_MAX - capacity ||
        (self.length >= 0 && position >= self.length)) return NO;
    [self.task cancel];
    self.start = position;
    self.requestCapacity = capacity;
    self.maxRequestedBytes = MAX(self.maxRequestedBytes, capacity);
    self.window.length = 0;
    self.valid = NO;
    self.ready = NO;
    self.expected = 0;
    self.completed = dispatch_semaphore_create(0);
    NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:self.url];
    [request setValue:[NSString stringWithFormat:@"bytes=%lld-%lld",
        (long long)position, (long long)position + (long long)capacity - 1] forHTTPHeaderField:@"Range"];
    [request setValue:@"identity" forHTTPHeaderField:@"Accept-Encoding"];
    [request setValue:self.validator forHTTPHeaderField:@"If-Range"];
    self.task = [self.session dataTaskWithRequest:request];
    self.requests++;
    self.requestStarted = NSProcessInfo.processInfo.systemUptime;
    [self.task resume];
    return YES;
}

- (BOOL)promote {
    for (unsigned attempt = 0; attempt < 2; attempt++) {
        dispatch_semaphore_t semaphore;
        BOOL waiting;
        double started = NSProcessInfo.processInfo.systemUptime;
        @synchronized (self) {
            if (self.closed) return NO;
            BOOL reusable = self.task && self.position >= self.start &&
                self.position - self.start < (int64_t)self.requestCapacity;
            if (attempt || !reusable) {
                NSUInteger capacity = self.legacy || !self.requestCapacity ? SLRangeStartup :
                    SLRangeNextWindow(self.requestCapacity, self.lastRequestSeconds, self.lowMemory);
                if (![self startAt:self.position capacity:capacity]) return NO;
                if (attempt) self.retries++;
            }
            waiting = !self.ready;
            semaphore = self.completed;
            if (waiting && self.activeWindow.length) self.starvationWaits++;
        }
        long timeout = waiting ? dispatch_semaphore_wait(semaphore, dispatch_time(DISPATCH_TIME_NOW, 10 * NSEC_PER_SEC)) : 0;
        @synchronized (self) {
            if (waiting && self.activeWindow.length)
                self.starvationSeconds += NSProcessInfo.processInfo.systemUptime - started;
            [self.task cancel];
            self.task = nil;
            if (self.closed) return NO;
            if (!timeout && self.ready && self.valid && self.position >= self.start &&
                self.position - self.start < (int64_t)self.window.length) {
                NSMutableData *previous = self.activeWindow;
                self.activeWindow = self.window;
                self.activeStart = self.start;
                self.window = previous;
                self.window.length = 0;
                return YES;
            }
        }
    }
    return NO;
}

- (int)read:(uint8_t *)bytes capacity:(int)capacity {
    if (capacity <= 0) return AVERROR(EINVAL);
    @synchronized (self) {
        if (self.closed) return AVERROR_EXIT;
        if (self.length >= 0 && self.position >= self.length) return AVERROR_EOF;
    }
    if (self.position < self.activeStart ||
        self.position - self.activeStart >= (int64_t)self.activeWindow.length) {
        if (![self promote]) return AVERROR(EIO);
    }
    @synchronized (self) {
        if (self.closed) return AVERROR_EXIT;
        NSUInteger offset = (NSUInteger)(self.position - self.activeStart);
        NSUInteger count = MIN((NSUInteger)capacity, self.activeWindow.length - offset);
        memcpy(bytes, (const uint8_t *)self.activeWindow.bytes + offset, count);
        self.position += count;
        if (!self.legacy && !self.task && self.position - self.activeStart >= (int64_t)self.activeWindow.length / 2) {
            int64_t next = self.activeStart + self.activeWindow.length;
            [self startAt:next capacity:SLRangeNextWindow(self.requestCapacity, self.lastRequestSeconds, self.lowMemory)];
        }
        return (int)count;
    }
}

- (int64_t)seek:(int64_t)offset whence:(int)whence {
    whence &= ~AVSEEK_FORCE;
    if (whence == AVSEEK_SIZE) return self.length >= 0 ? self.length : AVERROR(ENOSYS);
    int64_t base = 0;
    if (whence == SEEK_CUR) base = self.position;
    else if (whence == SEEK_END && self.length >= 0) base = self.length;
    else if (whence != SEEK_SET) return AVERROR(ENOSYS);
    if (offset < -base || offset > INT64_MAX - base) return AVERROR(EINVAL);
    int64_t destination = base + offset;
    if (self.length >= 0 && destination > self.length) return AVERROR(EINVAL);
    self.position = destination;
    return destination;
}

- (void)close {
    @synchronized (self) {
        if (self.closed) return;
        self.closed = YES;
        if (self.pressureObserver) [NSNotificationCenter.defaultCenter removeObserver:self.pressureObserver];
        self.pressureObserver = nil;
        [self.task cancel];
        [self.session invalidateAndCancel];
        if (self.completed) dispatch_semaphore_signal(self.completed);
    }
}
@end

static int SLRangeRead(void *opaque, uint8_t *bytes, int capacity) {
    return [(__bridge SLNativeRange *)opaque read:bytes capacity:capacity];
}
static int64_t SLRangeSeek(void *opaque, int64_t offset, int whence) {
    return [(__bridge SLNativeRange *)opaque seek:offset whence:whence];
}
