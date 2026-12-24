import { useLiveQuery } from "dexie-react-hooks";

import db from "App/db/db";

// Live number of comments of each COMMENT listing: { [listingId]: count }.
export default function useCommentCountsByListingId(listings) {
  const idsKey = (listings ?? []).map((l) => l.id).join(",");

  const counts = useLiveQuery(async () => {
    const ids = idsKey ? idsKey.split(",") : [];
    if (!ids.length) return {};
    const rows = await db.comments.where("listingId").anyOf(ids).toArray();
    return rows.reduce((acc, comment) => {
      if (comment.deletedAt) return acc;
      acc[comment.listingId] = (acc[comment.listingId] ?? 0) + 1;
      return acc;
    }, {});
  }, [idsKey]);

  return counts ?? {};
}
