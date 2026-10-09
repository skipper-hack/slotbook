import { CalendarDays, Clock3, MapPin } from "lucide-react";
import type { Booking } from "@/lib/bookings";
import { bookingDate, bookingHours } from "@/lib/schedule";

export function BookingRow({ booking, review, activity, children }: {
  booking: Booking;
  review?: "pending" | "reviewed";
  activity?: string;
  children?: React.ReactNode;
}) {
  const past = booking.start <= new Date();
  const label = past && booking.status === "pending" ? "Expired" : {
    pending: "Awaiting review",
    approved: "Approved",
    declined: "Declined",
    cancelled: "Cancelled",
  }[booking.status];

  return (
    <li className="booking-row">
      <div className="booking-row-body">
        <div className="booking-row-title">
          <h3>{booking.purpose}</h3>
          {review !== "pending" && (
            <span className="status" data-status={past && booking.status === "pending" ? "expired" : booking.status}>
              {label}
            </span>
          )}
        </div>
        <div className="booking-metadata">
          <span><MapPin size={15} aria-hidden="true" /> {booking.room}</span>
          <span><CalendarDays size={15} aria-hidden="true" /> {bookingDate(booking.start)}</span>
          <span><Clock3 size={15} aria-hidden="true" /> {bookingHours(booking.start, booking.end)}</span>
        </div>
        {review && (
          <p className="booking-member">Requested by {booking.member} · {bookingDate(booking.createdAt)}</p>
        )}
        {activity && <p className="booking-member">{activity}</p>}
      </div>
      {children}
    </li>
  );
}
