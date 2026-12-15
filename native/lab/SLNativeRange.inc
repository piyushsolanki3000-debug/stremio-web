// One bounded HTTPS range in flight. NSURLSession handles trust evaluation and
// authentication challenges using its default policy. FFmpeg only sees bytes.
enum { SLRangeWindow = 256 * 1024 };
@interface SLNativeRange : NSObject <NSURLSessionDataDelegate>
@property(nonatomic,strong) NSURL *url;
@property(nonatomic,strong) NSURLSession *session;
@property(nonatomic,strong) NSURLSessionDataTask *task;
@property(nonatomic,strong) dispatch_semaphore_t completed;
@property(nonatomic,strong) NSMutableData *window;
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
        if (![response.URL.host.lowercaseString isEqual:request.URL.host.lowercaseString]) {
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
        long long start = 0, end = 0, total = 0;
        int matched = 0;
        const char *value = range.UTF8String;
        if (value && range.length <= 96)
            matched = sscanf(value, "bytes %lld-%lld/%lld", &start, &end, &total);
        if (http.statusCode == 206 && (!encoding || [encoding.lowercaseString isEqual:@"identity"]) &&
            matched == 3 && start == self.start && start >= 0 && end >= start && total > end &&
            end - start < SLRangeWindow && (self.length < 0 || total == self.length) &&
            (!self.validator || [self.validator isEqual:etag])) {
            if (!self.validator && [etag hasPrefix:@"\""]) self.validator = etag;
            self.length = total;
            self.expected = end - start + 1;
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
        self.peakBytes = MAX(self.peakBytes, self.window.length);
    }
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task didCompleteWithError:(NSError *)error {
    @synchronized (self) {
        if (task != self.task) return;
        self.valid = !error && self.valid && self.window.length == (NSUInteger)self.expected;
        dispatch_semaphore_signal(self.completed);
    }
}

- (BOOL)fetch {
    for (unsigned attempt = 0; attempt < 2; attempt++) {
        dispatch_semaphore_t semaphore = dispatch_semaphore_create(0);
        @synchronized (self) {
            if (self.closed || self.position > INT64_MAX - SLRangeWindow) return NO;
            NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:self.url];
            self.start = self.position;
            self.window = [NSMutableData dataWithCapacity:SLRangeWindow];
            self.valid = NO;
            self.expected = 0;
            self.completed = semaphore;
            [request setValue:[NSString stringWithFormat:@"bytes=%lld-%lld",
                (long long)self.start, (long long)self.start + SLRangeWindow - 1] forHTTPHeaderField:@"Range"];
            [request setValue:@"identity" forHTTPHeaderField:@"Accept-Encoding"];
            [request setValue:self.validator forHTTPHeaderField:@"If-Range"];
            self.task = [self.session dataTaskWithRequest:request];
            self.requests++;
            if (attempt) self.retries++;
            [self.task resume];
        }
        long result = dispatch_semaphore_wait(semaphore, dispatch_time(DISPATCH_TIME_NOW, 10 * NSEC_PER_SEC));
        @synchronized (self) {
            [self.task cancel];
            self.task = nil;
            if (self.closed) return NO;
            if (!result && self.valid) return YES;
            self.valid = NO;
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
    if (!self.valid || self.position < self.start ||
        self.position - self.start >= (int64_t)self.window.length) {
        if (![self fetch]) return AVERROR(EIO);
    }
    NSUInteger offset = (NSUInteger)(self.position - self.start);
    NSUInteger count = MIN((NSUInteger)capacity, self.window.length - offset);
    memcpy(bytes, (const uint8_t *)self.window.bytes + offset, count);
    self.position += count;
    return (int)count;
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
        self.closed = YES;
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
