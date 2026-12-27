# Eva Shared View

[中文](README.md) · [Releases](https://github.com/Toki-8424/dsh-shared-view/releases) · [Changelog](CHANGELOG.md)

Annotate multiple regions in DeepSeek Harness and send one batch to a separate side conversation. The main composer stays available. No custom theme is required.

Download the `.tgz` release. Add the local package in DSH Plugins, or extract it and select the `package` directory containing `package.json`. Keep linked directories in place. Disable any internal preview first to avoid tool conflicts. Desktop profiles are managed by the application. The following command is for the standalone Web profile only.

```sh
dsh plugin --profile web add https://github.com/Toki-8424/dsh-shared-view/releases/download/v1.3.0/dsh-shared-view-1.3.0.tgz
```

Enable the plugin. Open **Annotate** or **Shared view**. Click the canvas, paste a screenshot with Ctrl+V or ⌘V, and draw a box. Add a note and draw the next box. Review all crops before sending. Ask your assistant to use `shared_view` for a blue annotation. Some controls use Chinese labels.

For a website menu inside a dialog, capture a screenshot while both are visible. Redact private text, paste the image, box the dialog and then the button. Specify its layer and name. The plugin cannot inspect the site's internal controls through the sandbox. A native modal may block the panel until dismissed.

Drop an image or choose one of three canvas heights. While annotating, focus the panel outside text fields and use Ctrl/⌘+Z to undo and Shift+Ctrl/⌘+Z to redo. Ctrl/⌘+Enter inside a note or follow-up submits the entire batch.

Use A/B on the offline map to try comparison. For your own images, open A, choose A/B and load a second image with the same pixel dimensions. Drag the slider or focus it and use the arrow keys. Return to one version before annotating. Track review status manually on submitted items. Progress is held in memory until reload.

Removing a crop can still leave the site hostname, port and coordinates in a submission. Temporary script permission can span redirects. Switch back to the offline map to unload a page. Voice processing runs on the DSH host.

Manually save notes and follow-ups before reloading. Each session has one plaintext snapshot in origin-local storage (64,000 characters, no image or position metadata). Other scripts on this origin can read it. Changing ports or clearing site data may prevent recovery. Restore into an empty editor and confirm before sending. Clear the snapshot manually before uninstalling. Sending does not erase it.

The package targets DSH 0.3.0-rc.5 and 0.4.0-rc.1. Remove the installed plugin and install the desired release to roll back. Local image crops preserve text. DSH controls use simplified layouts. Embedded pages can refuse framing and cannot be captured or controlled directly. Voice input requires SenseVoice. Side conversations inherit context and use the configured model and billing. MIT licensed.
