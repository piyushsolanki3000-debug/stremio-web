#import <AVFoundation/AVFoundation.h>

typedef void (^SLAudioSampleResult)(double start, NSArray<NSNumber *> *levels);

@interface SLAudioSampler : NSObject
- (void)startWithItem:(AVPlayerItem *)item result:(SLAudioSampleResult)result;
- (void)cancel;
@end
