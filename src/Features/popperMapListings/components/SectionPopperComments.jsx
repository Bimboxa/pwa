import SectionComments from "Features/comments/components/SectionComments";

import useCommentListings from "Features/comments/hooks/useCommentListings";
import useComments from "Features/comments/hooks/useComments";

// "Infos" side of PopperMapListings (Infos module, last side of the header
// toggle): the infos listings of the scope and the infos of the displayed
// one, reordered by drag and drop — same content as the module's left panel
// (PanelComments), reachable while that panel is hidden.
export default function SectionPopperComments() {
  // data

  const { commentListings, selectedListing, loading } = useCommentListings();
  const comments = useComments({ listingId: selectedListing?.id });

  // render

  return (
    <SectionComments
      commentListings={commentListings}
      selectedListing={selectedListing}
      comments={comments}
      loading={loading}
    />
  );
}
