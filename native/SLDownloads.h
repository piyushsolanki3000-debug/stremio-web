#import <Foundation/Foundation.h>

@interface SLDownloads : NSObject
@property(nonatomic,copy) void (^changed)(NSArray *items);
- (void)sendSnapshot;
- (void)refreshArtwork;
- (void)updateMetadata:(NSDictionary *)media identifier:(NSString *)identifier;
- (void)add:(NSDictionary *)media URL:(NSURL *)url;
- (void)action:(NSString *)action identifier:(NSString *)identifier;
- (NSDictionary *)completed:(NSString *)identifier;
- (NSURL *)fileFor:(NSString *)identifier;
- (void)savePosition:(double)time identifier:(NSString *)identifier;
@end
