# Eva Shared View

Removing a crop can still leave the site hostname, port and coordinates in a submission. Temporary script permission can span redirects. Switch back to the offline map to unload a page. Voice processing runs on the DSH host.

[中文](README.md) · [Releases](https://github.com/Toki-8424/dsh-shared-view/releases) · [Changelog](CHANGELOG.md)

Annotate multiple regions in DeepSeek Harness and send one batch to a separate side conversation. The main composer stays available. No custom theme is required.

Download the `.tgz` release. Add the local package in DSH Plugins, or extract it and select the `package` directory containing `package.json`. Keep linked directories in place. Disable any internal preview first to avoid tool conflicts. Desktop profiles are managed by the application. The following command is for the standalone Web profile only.

```sh
dsh plugin --profile web add https://github.com/Toki-8424/dsh-shared-view/releases/download/v1.0.0/dsh-shared-view-1.0.0.tgz
```

Enable the plugin. Open **Annotate** or **Shared view**. Click the canvas, paste a screenshot with Ctrl+V or ⌘V, and draw a box. Add a note and draw the next box. Review all crops before sending. Ask your assistant to use `shared_view` for a blue annotation. Some controls use Chinese labels.

The initial build targets DSH 0.3.0-rc.5 and 0.4.0-rc.1. It keeps drafts in memory. Save your work before reloads or upgrades. Remove the installed plugin and install the desired release to roll back. Local image crops preserve text. DSH controls use simplified layouts. Embedded pages can refuse framing and cannot be captured or controlled directly. Local voice input requires SenseVoice. Side conversations inherit context and use the configured model and billing. MIT licensed.
