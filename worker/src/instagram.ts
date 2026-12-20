export function endpoint(id: string) {
  return "https://www.instagram.com/p/" + id + "/embed/captioned/";
}

export function extract(html: string, id: string): string | undefined {
  const encoded = html.match(/"contextJSON"\s*:\s*("(?:[^"\\]|\\.)*")/)?.[1];
  if (!encoded) return;
  const data = JSON.parse(JSON.parse(encoded));
  const post = data.gql_data?.shortcode_media;
  if (data.context?.copyright_blocked || post?.shortcode !== id) return;
  const item = post.edge_sidecar_to_children
    ? post.edge_sidecar_to_children.edges[0]?.node
    : post;
  if (item?.is_video === true) return item.video_url;
  if (item?.is_video === false && item.__typename !== "GraphSidecar")
    return item.display_url;
}
