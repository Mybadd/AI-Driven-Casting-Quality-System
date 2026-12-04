# Using CastingIQ

Open the dashboard after following [the setup guide](../README.md#run-locally). Navigate with the sidebar, the narrow-screen menu, or **Ctrl+K** (**⌘K** on macOS) to search for a page. Page links support bookmarks and browser back/forward navigation.

## Explore observed batches

**Overview** summarizes the supplied workbook. Change the outcome on the quality profile and select a temperature band to see its rate and batch count. Open **Batch explorer** for all four outcomes. Select an alloy and inspect a temperature band in the chart or table. With an alloy selected, the chart markers show the all-alloy value for each band. A dash means the group has no records.

These panels use a committed snapshot and work independently of the API. Each observed rate is the fraction of records with that label in the selected group. Yield is the mean recorded yield.

## Run an investigation

1. In **Batch analysis**, enter an alloy, pour temperature, mold moisture, cooling time and riser. For a walkthrough, use `Al-Si`, `710`, `3.0`, `330` and `1.25`. Choose **Analyze casting** to score and save the run.
2. **Quality results** shows Defect, Porosity and Scrap scores and states, alongside the Isolation Forest result. A Defect score of 0.50 falls inside Review. The binary research cutoff is 0.48 and High-risk begins at 0.58.
3. In **Engineering review**, choose an outcome. Signed contributions add to the reference log-odds. A positive contribution raises this casting's model score, and a negative contribution lowers it. Review the accompanying process guidance alongside physical inspection.
4. In **What-if explorer**, choose an outcome and enter comma-separated temperatures and moisture levels. The dashboard accepts up to eight distinct values per axis. It ranks the five lowest estimated risks and displays changes in percentage points. **Use settings** transfers a candidate to the analysis form.
5. In **Defect optimizer**, search recorded same-alloy settings labelled defect-free. Compare the smallest adjustment, lowest predicted defect score and balanced choice. The same setting can win several objectives. A search can also find no improvement.
6. Open **Analysis history** to revisit stored inputs and scores. Older records can include global importance rankings from an earlier explanation workflow.

On **Methodology**, switch between **Binary cutoffs** and **Dashboard states** to compare how many held-out records would trigger each policy and how often High-risk captures a labelled event. **Photo CNN** shows the separate confusion matrix for the image model used in the reference inspections. Proposed process adjustments require physical validation before use as operating settings.

## Inspect a photo

1. Open **Visual inspection**. Select **Impeller A** or **Impeller B**, or upload a still JPEG, PNG or WebP of up to 10 MiB and 16 megapixels. Use a front-facing photograph taken under consistent light. The reference photos are two original, held-out examples. [Photograph credits](../frontend/public/inspection/CREDITS.txt)
2. Compare **Original**, **Grayscale** and **Edges**. The browser samples up to 512 pixels along the long edge. Brighter Sobel edges mark stronger changes in brightness. Open **Measurement details** for the histogram, contrast and strong-edge definitions. Part boundaries, shadows and glare all contribute to these measurements.
3. With the CNN ready, choose **Run image inspection**. Only this action sends the original photo to the local API. The API honors camera orientation, composites partial transparency over white and processes the photo in memory. When the service is unavailable, **View recorded result** opens a saved CNN analysis for the selected reference. Uploaded photographs require live inference.
4. Read both class scores and choose **Class evidence**. The compact CNN highlights areas that favored the predicted appearance class. Its 8 × 8 grid has no pixel-level defect labels. A high score describes this model’s preference on this photograph. Its accuracy has been measured only on the source impeller dataset. [Training setup, evaluation and limitations](../src/models/image/README.md)

## Check readiness

[API readiness](http://127.0.0.1:8000/health) reports `tabular_ready` for process model files and `vision_ready` when the server can load a casting image model. The compact CNN uses a locally prepared checkpoint. An existing trained ResNet-18 can also supply the two class scores. Restart the API after replacing model files. [Local setup](../README.md#run-locally)
