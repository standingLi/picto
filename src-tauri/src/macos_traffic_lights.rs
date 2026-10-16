//! Position macOS traffic lights with real top/left padding.
//!
//! Tauri/wry's `trafficLightPosition` only shifts X and grows the titlebar
//! container by Y — it does **not** vertically inset the buttons, so they
//! stay flush to the top. We re-layout them ourselves and re-apply after
//! AppKit layout passes that reset the frames.

use objc2::MainThreadMarker;
use objc2_app_kit::{NSView, NSWindow, NSWindowButton};
use objc2_foundation::NSRect;

/// Must match `.shell` titlebar row height in `src/index.css`.
pub const TITLEBAR_HEIGHT: f64 = 44.0;
/// Left inset to the close button.
pub const LIGHT_X: f64 = 18.0;

/// Reposition the three window buttons inside a titlebar-height strip.
pub fn apply_traffic_lights(ns_window: *mut std::ffi::c_void) {
  if ns_window.is_null() {
    return;
  }
  let Some(_mtm) = MainThreadMarker::new() else {
    return;
  };

  // SAFETY: pointer from Tauri `ns_window()` on the main thread.
  unsafe {
    let window = &*(ns_window as *const NSWindow);

    let Some(close) = window.standardWindowButton(NSWindowButton::CloseButton) else {
      return;
    };
    let Some(miniaturize) = window.standardWindowButton(NSWindowButton::MiniaturizeButton) else {
      return;
    };
    let zoom = window.standardWindowButton(NSWindowButton::ZoomButton);

    let Some(button_superview) = close.superview() else {
      return;
    };
    let Some(titlebar_container) = button_superview.superview() else {
      return;
    };

    let close_frame = NSView::frame(&close);
    let mini_frame = NSView::frame(&miniaturize);
    let space_between = mini_frame.origin.x - close_frame.origin.x;
    if !space_between.is_finite() || space_between <= 0.0 {
      return;
    }

    let button_h = close_frame.size.height;
    let container_h = TITLEBAR_HEIGHT.max(button_h + 8.0);
    let window_frame = window.frame();

    let mut titlebar_frame: NSRect = NSView::frame(&titlebar_container);
    titlebar_frame.size.height = container_h;
    titlebar_frame.origin.y = window_frame.size.height - container_h;
    titlebar_container.setFrame(titlebar_frame);

    let button_y = ((container_h - button_h) / 2.0).max(0.0);

    let mut buttons = vec![close, miniaturize];
    if let Some(z) = zoom {
      buttons.push(z);
    }

    for (i, button) in buttons.into_iter().enumerate() {
      let mut frame = NSView::frame(&button);
      frame.origin.x = LIGHT_X + (i as f64) * space_between;
      frame.origin.y = button_y;
      button.setFrame(frame);
    }
  }
}
