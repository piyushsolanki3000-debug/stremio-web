- (void)labFailNativePresentation:(NSString *)reason {
    dispatch_async(dispatch_get_main_queue(), ^{ [self labFailRendering:reason]; });
}

// Coalesce producer wakeups into one serial worker delivery. FSPlayer has already
// selected the due frame against its audio master clock.
- (void)labScheduleNativeFrame {
    [self.renderSnapshotLock lock];
    if (!self.labNativeLayer || self.labNativeDeliveryPending) {
        [self.renderSnapshotLock unlock];
        return;
    }
    self.labNativeDeliveryPending = YES;
    __weak FSMetalView *weakView = self;
    dispatch_async(self.labNativeQueue, ^{
        FSMetalView *view = weakView;
        if (!view) return;
        [view.renderSnapshotLock lock];
        view.labNativeDeliveryPending = NO;
        [view.renderSnapshotLock unlock];
        FSLabCount(26, 1);
        uint64_t cpu = FSLabProfileBegin(3);
        @try {
            [view labDrawNativeFrame];
        } @catch (NSException *exception) {
            [view labFailNativePresentation:[NSString stringWithFormat:@"Native presentation %@: %@", exception.name, exception.reason]];
        } @finally {
            FSLabProfileEnd(3, cpu);
        }
    });
    [self.renderSnapshotLock unlock];
}

// Inline decoded-buffer presentation. FSPlayer's audio-master scheduling
// selects due pictures before this renderer receives them.
- (void)labAttachNativeLayer {
    if (!self.superview || self.labNativeLayer) return;
    AVSampleBufferDisplayLayer *layer = [AVSampleBufferDisplayLayer layer];
    layer.frame = self.frame;
    layer.videoGravity = AVLayerVideoGravityResizeAspect;
    layer.backgroundColor = UIColor.blackColor.CGColor;
    self.backgroundColor = UIColor.clearColor;
    self.opaque = NO;
    self.layer.opaque = NO;
    self.clearColor = MTLClearColorMake(0, 0, 0, 0);
    self.colorPixelFormat = MTLPixelFormatBGRA8Unorm;
    [self.superview.layer insertSublayer:layer below:self.layer];
    [self.renderSnapshotLock lock];
    self.labNativeLayer = layer;
    [self.renderSnapshotLock unlock];
    FSLabStartupStage(@"native-layer", @"Decoded VideoToolbox buffers / serial enqueue");
}

// These lifecycle operations run on the view's main thread. The snapshot
// lock serializes flush/remove against CoreMedia enqueue on the worker.
- (void)labResetNativeLayerRemoving:(BOOL)remove {
    [self.renderSnapshotLock lock];
    @try {
        if (remove) {
            [self.labNativeLayer flushAndRemoveImage];
            [self.labNativeLayer removeFromSuperlayer];
            self.labNativeLayer = nil;
        } else {
            [self.labNativeLayer flush];
        }
        self.labNativeLastBuffer = nil;
        self.labFirstFrameSubmitted = NO;
        ++self.labNativeGeneration;
    } @finally {
        [self.renderSnapshotLock unlock];
    }
    // Join outstanding weak-view deliveries before UIKit can release the view.
    // The producer cannot schedule new work once the layer is detached.
    if (remove) dispatch_sync(self.labNativeQueue, ^{});
}

- (void)labFlushInlineVideo {
    if (!self.labNativeMode) return;
    [self.renderSnapshotLock lock];
    self.labNativeSeeking = YES;
    self.currentFrame = nil;
    self.drawingFrame = nil;
    self.lastDrawnFrame = nil;
    [self.labNativeLayer flushAndRemoveImage];
    self.labNativeLastBuffer = nil;
    self.labNativePendingSubtitle = nil;
    self.labFirstFrameSubmitted = NO;
    ++self.labNativeGeneration;
    [self.renderSnapshotLock unlock];
    [self labDrawPendingSubtitle];
}

- (void)labResumeInlineVideoAfterSeek {
    if (!self.labNativeMode) return;
    [self.renderSnapshotLock lock];
    self.labNativeSeeking = NO;
    [self.renderSnapshotLock unlock];
    [self labScheduleNativeFrame];
}

- (void)labDrawNativeFrame {
    [self.renderSnapshotLock lock];
    @try {
        AVSampleBufferDisplayLayer *layer = self.labNativeLayer;
        if (!layer || self.labRenderFailed || self.isEnterBackground || self.labNativeSeeking) return;
        if (layer.status == AVQueuedSampleBufferRenderingStatusFailed) {
            [self labFailNativePresentation:layer.error.localizedDescription ?: @"Native sample buffer renderer failed"];
            return;
        }
        FSMetalRenderFrame *frame = self.currentFrame;
        CVPixelBufferRef pixel = frame.videoPicture;
        if (!pixel) return;
        if (frame.autoZRotate % 360 != 0 || (frame.sarNum > 0 && frame.sarDen > 0 && frame.sarNum != frame.sarDen)) {
            [self labFailNativePresentation:@"Native experiment supports unrotated square-pixel MKV; select Metal for this source"];
            return;
        }
        if (self.labNativeLastBuffer.videoPicture != pixel) {
            if (!layer.readyForMoreMediaData) {
                FSLabCount(24, 1);
                return;
            }
            OSType format = CVPixelBufferGetPixelFormatType(pixel);
            if (format != kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange &&
                format != kCVPixelFormatType_420YpCbCr8BiPlanarFullRange) {
                [self labFailNativePresentation:@"Native experiment requires 8-bit NV12 VideoToolbox output"];
                return;
            }
            size_t width = CVPixelBufferGetWidth(pixel), height = CVPixelBufferGetHeight(pixel);
            if (frame.w > 0 && frame.h > 0 && ((size_t)frame.w < width || (size_t)frame.h < height) &&
                !CVBufferGetAttachment(pixel, kCVImageBufferCleanApertureKey, NULL)) {
                NSDictionary *crop = @{
                    (__bridge NSString *)kCVImageBufferCleanApertureWidthKey: @(frame.w),
                    (__bridge NSString *)kCVImageBufferCleanApertureHeightKey: @(frame.h),
                    (__bridge NSString *)kCVImageBufferCleanApertureHorizontalOffsetKey: @((frame.w - (double)width)/2),
                    (__bridge NSString *)kCVImageBufferCleanApertureVerticalOffsetKey: @((frame.h - (double)height)/2)};
                CVBufferSetAttachment(pixel, kCVImageBufferCleanApertureKey, (__bridge CFDictionaryRef)crop,
                                      kCVAttachmentMode_ShouldPropagate);
            }
            CMVideoFormatDescriptionRef description = (__bridge CMVideoFormatDescriptionRef)self.labNativeFormat;
            OSStatus status = noErr;
            if (!description || !CMVideoFormatDescriptionMatchesImageBuffer(description, pixel)) {
                description = NULL;
                status = CMVideoFormatDescriptionCreateForImageBuffer(kCFAllocatorDefault, pixel, &description);
                self.labNativeFormat = CFBridgingRelease(description);
                if (description) FSLabCount(27, 1);
            }
            CMSampleBufferRef sample = NULL;
            if (status == noErr && description) {
                // The worker has already paced the picture against the audio clock.
                // Do not introduce a second independently advancing media clock.
                CMSampleTimingInfo timing = {kCMTimeInvalid, CMClockGetTime(CMClockGetHostTimeClock()), kCMTimeInvalid};
                status = CMSampleBufferCreateReadyWithImageBuffer(kCFAllocatorDefault, pixel, description, &timing, &sample);
            }
            if (status != noErr || !sample) {
                if (sample) CFRelease(sample);
                [self labFailNativePresentation:[NSString stringWithFormat:@"Native sample creation failed (%d)", (int)status]];
                return;
            }
            @try {
                CFArrayRef list = CMSampleBufferGetSampleAttachmentsArray(sample, true);
                if (list && CFArrayGetCount(list) > 0) {
                    CFMutableDictionaryRef entry = (CFMutableDictionaryRef)CFArrayGetValueAtIndex(list, 0);
                    CFDictionarySetValue(entry, kCMSampleAttachmentKey_DisplayImmediately, kCFBooleanTrue);
                }
                [layer enqueueSampleBuffer:sample];
            } @finally {
                CFRelease(sample);
            }
            FSLabCount(28, 1);
            self.labNativeLastBuffer = frame;
            FSLabCount(23, 1);
        }
        id<MTLTexture> subtitleTexture = frame.subTexture;
        if (subtitleTexture != self.labNativePendingSubtitle || self.labNativeSubtitleNeedsRetry) {
            self.labNativePendingSubtitle = subtitleTexture;
            if (!self.labNativeSubtitlePending) {
                self.labNativeSubtitlePending = YES;
                __weak FSMetalView *weakView = self;
                dispatch_async(dispatch_get_main_queue(), ^{
                    [weakView labDrawPendingSubtitle];
                });
            }
        }
        self.lastDrawnFrame = frame;
        if (!self.labFirstFrameSubmitted && layer.status == AVQueuedSampleBufferRenderingStatusRendering) {
            self.labFirstFrameSubmitted = YES;
            FSLabStartupStage(@"native-rendering", @"Display layer rendering status; physical scanout unobservable");
            NSUInteger generation = self.labNativeGeneration;
            dispatch_async(dispatch_get_main_queue(), ^{
                [self.renderSnapshotLock lock];
                BOOL current = generation == self.labNativeGeneration;
                [self.renderSnapshotLock unlock];
                if (current && self.window && !self.labRenderFailed)
                    [[NSNotificationCenter defaultCenter] postNotificationName:@"FSLabFirstFrameReady" object:self];
            });
        }
    } @finally {
        [self.renderSnapshotLock unlock];
    }
}

- (void)labDrawPendingSubtitle {
    [self.renderSnapshotLock lock];
    id<MTLTexture> subtitleTexture = self.labNativePendingSubtitle;
    self.labNativeSubtitlePending = NO;
    self.labNativeSubtitleNeedsRetry = NO;
    [self.renderSnapshotLock unlock];
    if (!self.window || self.isEnterBackground || self.labRenderFailed) return;
    CGSize drawableSize = self.drawableSize;
    if (subtitleTexture != self.labNativeSubtitleTexture ||
        (subtitleTexture && !CGSizeEqualToSize(drawableSize, self.labNativeSubtitleSize))) {
        id<CAMetalDrawable> drawable = self.currentDrawable;
        MTLRenderPassDescriptor *pass = self.currentRenderPassDescriptor;
        if (!drawable || !pass) {
            [self.renderSnapshotLock lock];
            self.labNativeSubtitleNeedsRetry = YES;
            [self.renderSnapshotLock unlock];
            return;
        }
        pass.colorAttachments[0].loadAction = MTLLoadActionClear;
        pass.colorAttachments[0].clearColor = MTLClearColorMake(0, 0, 0, 0);
        if (!self.commandQueue) self.commandQueue = [self.device newCommandQueue];
        id<MTLCommandBuffer> command = [self.commandQueue commandBuffer];
        id<MTLRenderCommandEncoder> encoder = [command renderCommandEncoderWithDescriptor:pass];
        if (!encoder || (subtitleTexture && ![self setupSubPipelineIfNeed])) {
            [self labFailRendering:@"Native presentation subtitle overlay unavailable"];
            return;
        }
        if (subtitleTexture) [self encodeSubtitle:encoder drawableSize:self.drawableSize
                                           texture:subtitleTexture pipeline:self.subPipeline];
        [encoder endEncoding];
        [command presentDrawable:drawable];
        [command commit];
        self.labNativeSubtitleTexture = subtitleTexture;
        self.labNativeSubtitleSize = drawableSize;
        FSLabCount(25, 1);
    }
}
