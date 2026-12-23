- (void)applicationDidBecomeActive:(NSNotification *)notification {
    if (!self.web.hidden) [self send:@"piMacForeground" arguments:@[]];
}
- (void)webView:(WKWebView *)webView runOpenPanelWithParameters:(WKOpenPanelParameters *)parameters
    initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(NSArray<NSURL *> *))completionHandler {
    if (webView!=self.web || !frame.isMainFrame || ![self isShell:self.web.URL] || self.window.attachedSheet) {
        completionHandler(nil);return;
    }
    NSOpenPanel *panel=NSOpenPanel.openPanel;
    panel.canChooseDirectories=NO;
    panel.allowsMultipleSelection=NO;
    [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse response) {
        completionHandler(response==NSModalResponseOK?panel.URLs:nil);
    }];
}
- (void)webView:(WKWebView *)webView runJavaScriptConfirmPanelWithMessage:(NSString *)message
    initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(BOOL))completionHandler {
    if (webView!=self.web || !frame.isMainFrame || ![self isShell:self.web.URL] || self.window.attachedSheet) {
        completionHandler(NO);return;
    }
    NSAlert *alert=[NSAlert new];
    alert.messageText=message;
    [alert addButtonWithTitle:@"Continue"];
    [alert addButtonWithTitle:@"Cancel"];
    [alert beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse response) {
        completionHandler(response==NSAlertFirstButtonReturn);
    }];
}
- (void)webView:(WKWebView *)webView runJavaScriptAlertPanelWithMessage:(NSString *)message
    initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(void))completionHandler {
    if (webView!=self.web || !frame.isMainFrame || ![self isShell:self.web.URL] || self.window.attachedSheet) {
        completionHandler();return;
    }
    NSAlert *alert=[NSAlert new];
    alert.messageText=message;
    [alert addButtonWithTitle:@"OK"];
    [alert beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse response) {
        completionHandler();
    }];
}


- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
    if (webView!=self.web || ![self isShell:webView.URL] ||
        ![NSProcessInfo.processInfo.arguments containsObject:@"--pi-shell-smoke"]) return;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,2*NSEC_PER_SEC),dispatch_get_main_queue(), ^{
        [self.web evaluateJavaScript:@"document.documentElement.innerText.includes('Stremio Lite PI') && !document.getElementById('homePanel').hidden && typeof window.__piReply==='function'"
            completionHandler:^(id result,NSError *error) {
                if (error || ![result boolValue]) exit(41);
                SLMacSnapshot(self.web,@"pi-macos-native-home");
                puts("AppKit WKWebView loaded the PI Home with its storage bridge.");
                exit(0);
            }];
    });
}
