// Inline decoded-buffer presentation. FSPlayer's audio-master scheduling
// selects due pictures before this renderer receives them.
- (void)labAttachNativeLayer {
    if (!self.superview || self.labNativeLayer) return;
    self.labNativeLayer = [AVSampleBufferDisplayLayer layer];
    self.labNativeLayer.videoGravity = AVLayerVideoGravityResizeAspect;
    self.labNativeLayer.backgroundColor = UIColor.blackColor.CGColor;
    self.backgroundColor = UIColor.clearColor;
    self.opaque = NO;
    self.layer.opaque = NO;
    self.clearColor = MTLClearColorMake(0, 0, 0, 0);
    self.colorPixelFormat = MTLPixelFormatBGRA8Unorm;
    [self.superview.layer insertSublayer:self.labNativeLayer below:self.layer];
    FSLabStartupStage(@"native-layer", @"Decoded VideoToolbox buffers / FSPlayer audio-master pacing");
}

- (void)labFlushInlineVideo {
    if (!self.labNativeLayer) return;
    self.labNativeSeeking = YES;
    [self.renderSnapshotLock lock];
    self.currentFrame = nil;
    self.drawingFrame = nil;
    self.lastDrawnFrame = nil;
    [self.renderSnapshotLock unlock];
    [self.labNativeLayer flushAndRemoveImage];
    self.labNativeLastBuffer = nil;
    self.labFirstFrameSubmitted = NO;
}

- (void)labResumeInlineVideoAfterSeek {
    self.labNativeSeeking = NO;
    [self labWakeDisplayLink];
}

- (void)labDrawNativeFrame {
    if (!self.window || self.isEnterBackground || self.labNativeSeeking) return;
    [self labAttachNativeLayer];
    AVSampleBufferDisplayLayer *layer = self.labNativeLayer;
    if (!layer) return;
    if (layer.status == AVQueuedSampleBufferRenderingStatusFailed) {
        [self labFailRendering:layer.error.localizedDescription ?: @"Native sample buffer renderer failed"];
        return;
    }
    [self.renderSnapshotLock lock];
    @try {
        FSMetalRenderFrame *frame = self.drawingFrame;
        CVPixelBufferRef pixel = frame.videoPicture;
        if (!pixel) return;
        if (frame.autoZRotate % 360 != 0 || (frame.sarNum > 0 && frame.sarDen > 0 && frame.sarNum != frame.sarDen)) {
            [self labFailRendering:@"Native experiment supports unrotated square-pixel MKV; select Metal for this source"];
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
                [self labFailRendering:@"Native experiment requires 8-bit NV12 VideoToolbox output"];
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
            CMVideoFormatDescriptionRef description = NULL;
            CMSampleBufferRef sample = NULL;
            OSStatus status = CMVideoFormatDescriptionCreateForImageBuffer(kCFAllocatorDefault, pixel, &description);
            if (status == noErr && description) {
                // The worker has already paced the picture against the audio clock.
                // Do not introduce a second independently advancing media clock.
                CMSampleTimingInfo timing = {kCMTimeInvalid, CMClockGetTime(CMClockGetHostTimeClock()), kCMTimeInvalid};
                status = CMSampleBufferCreateReadyWithImageBuffer(kCFAllocatorDefault, pixel, description, &timing, &sample);
            }
            if (description) CFRelease(description);
            if (status != noErr || !sample) {
                if (sample) CFRelease(sample);
                [self labFailRendering:[NSString stringWithFormat:@"Native sample creation failed (%d)", (int)status]];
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
            self.labNativeLastBuffer = frame;
            FSLabCount(23, 1);
        }
        id<MTLTexture> subtitleTexture = frame.subTexture;
        if (subtitleTexture || self.labNativeSubtitleVisible) {
            id<CAMetalDrawable> drawable = self.currentDrawable;
            MTLRenderPassDescriptor *pass = self.currentRenderPassDescriptor;
            if (!drawable || !pass) return;
            pass.colorAttachments[0].loadAction = MTLLoadActionClear;
            pass.colorAttachments[0].clearColor = MTLClearColorMake(0, 0, 0, 0);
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
            self.labNativeSubtitleVisible = subtitleTexture != nil;
            FSLabCount(25, 1);
        }
        self.lastDrawnFrame = frame;
        if (!self.labFirstFrameSubmitted && layer.status == AVQueuedSampleBufferRenderingStatusRendering) {
            self.labFirstFrameSubmitted = YES;
            FSLabStartupStage(@"native-rendering", @"Display layer rendering status; physical scanout unobservable");
            dispatch_async(dispatch_get_main_queue(), ^{
                if (self.window && !self.labRenderFailed)
                    [[NSNotificationCenter defaultCenter] postNotificationName:@"FSLabFirstFrameReady" object:self];
            });
        }
    } @finally {
        [self.renderSnapshotLock unlock];
    }
}
