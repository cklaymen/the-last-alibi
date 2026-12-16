import { Module } from "@nestjs/common";
import { PresenceModule } from "../presence/index.js";
import { RoomsModule } from "../rooms/index.js";
import { PublicRoomsGateway } from "./public-rooms.gateway.js";
import { PublicRoomsService } from "./public-rooms.service.js";

@Module({
  imports: [RoomsModule, PresenceModule],
  providers: [PublicRoomsService, PublicRoomsGateway],
})
export class PublicRoomsModule {}
