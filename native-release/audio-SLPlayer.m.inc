[
  [
    "@property BOOL ready;",
    "@property BOOL ready;\n@property BOOL manualAudioSelection;"
  ],
  [
    "    self.apple = [AVPlayer playerWithURL:self.url];",
    "    self.apple = [AVPlayer playerWithURL:self.url];\n    if (self.preferEnglishAudio) {\n        AVPlayerItem *item = self.apple.currentItem;\n        __weak SLPlayer *player = self;\n        [item.asset loadValuesAsynchronouslyForKeys:@[@\"availableMediaCharacteristicsWithMediaSelectionOptions\"]\n            completionHandler:^{\n                dispatch_async(dispatch_get_main_queue(), ^{\n                    SLPlayer *owner = player;\n                    if (!owner || owner.closed || owner.manualAudioSelection || owner.apple.currentItem != item) return;\n                    AVMediaSelectionGroup *group = [item.asset mediaSelectionGroupForMediaCharacteristic:AVMediaCharacteristicAudible];\n                    if (!group) return;\n                    AVMediaSelectionOption *current = [item.currentMediaSelection selectedMediaOptionInMediaSelectionGroup:group];\n                    NSArray *english = [AVMediaSelectionGroup mediaSelectionOptionsFromArray:group.options withLocale:[NSLocale localeWithLocaleIdentifier:@\"en\"]];\n                    if (english.count && (!current || ![english containsObject:current]))\n                        [item selectMediaOption:english.firstObject inMediaSelectionGroup:group];\n                });\n            }];\n    }"
  ],
  [
    "    self.vlc.media = [VLCMedia mediaWithURL:self.url];",
    "    self.vlc.media = [VLCMedia mediaWithURL:self.url];\n    if (self.preferEnglishAudio) [self.vlc.media addOption:@\":audio-language=en,eng\"];"
  ],
  [
    "if (!self.ready || self.closed || identifier < 0) return;",
    "if (!self.ready || self.closed || identifier < 0) return;\n    self.manualAudioSelection = YES;"
  ]
]
