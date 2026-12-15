/** Provider metadata is best effort. A slow cloud-backed picker cannot hold up a completed save. */
export async function pickedName(query: Promise<{ name?: string }>, fallback: string) {
  let cancel = () => {};
  try {
    const response = await Promise.race([
      query,
      new Promise<undefined>((resolve) => {
        const timer = setTimeout(resolve, 1500);
        cancel = () => clearTimeout(timer);
      }),
    ]);
    const name = response?.name?.trim();
    return name && !/[\\/\x00-\x1f]/.test(name) && name !== "." && name !== ".." ? name : fallback;
  } catch {
    return fallback;
  } finally {
    cancel();
  }
}
