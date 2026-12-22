#import <CoreGraphics/CoreGraphics.h>
#import "PIArtwork.m"
#include <assert.h>

int main(void) {
    @autoreleasepool {
        CGColorSpaceRef color = CGColorSpaceCreateDeviceRGB();
        CGContextRef canvas = CGBitmapContextCreate(NULL,8,12,8,0,color,kCGImageAlphaNoneSkipLast);
        CGColorSpaceRelease(color);
        assert(canvas);
        CGContextSetRGBFillColor(canvas,0.1,0.4,0.7,1);
        CGContextFillRect(canvas,CGRectMake(0,0,8,12));
        CGImageRef image = CGBitmapContextCreateImage(canvas);
        CGContextRelease(canvas);
        assert(image);
        NSMutableData *jpeg = [NSMutableData data];
        CGImageDestinationRef destination = CGImageDestinationCreateWithData((__bridge CFMutableDataRef)jpeg,CFSTR("public.jpeg"),1,NULL);
        assert(destination);
        CGImageDestinationAddImage(destination,image,NULL);
        assert(CGImageDestinationFinalize(destination));
        CFRelease(destination);
        CGImageRelease(image);
        NSURLResponse *response = [[NSURLResponse alloc] initWithURL:[NSURL URLWithString:@"https://image.tmdb.org/t/p/w342/test.jpg"]
            MIMEType:@"image/jpeg" expectedContentLength:jpeg.length textEncodingName:nil];
        assert(PIArtworkComplete(jpeg,response));
        NSData *strip = [jpeg subdataWithRange:NSMakeRange(0,jpeg.length-2)];
        assert(!PIArtworkComplete(strip,response));
        assert(!PIArtworkComplete([@"not an image response" dataUsingEncoding:NSUTF8StringEncoding],response));
        puts("Valid thumbnail accepted; truncated and invalid image responses rejected.");
    }
    return 0;
}
