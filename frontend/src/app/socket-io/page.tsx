import type { Metadata } from "next";
import SocketIoConsole from "@/components/socket-io-console";

export const metadata: Metadata = {
  title: "Socket.IO | Request Lab",
  description: "Connect to the ReqNest backend and exchange real-time Socket.IO messages.",
};

export default function SocketIoPage() {
  return <SocketIoConsole />;
}
