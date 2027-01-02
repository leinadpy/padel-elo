import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { VenueInput } from '@padel-elo/shared';
import { RequirePermission } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { VenuesService } from './venues.service';

@Controller('groups/:groupId/venues')
export class VenuesController {
  constructor(private readonly venues: VenuesService) {}

  @Get()
  @RequirePermission('group.view')
  list(@Param('groupId') groupId: string) {
    return this.venues.list(groupId);
  }

  @Post()
  @RequirePermission('venue.manage')
  create(@Param('groupId') groupId: string, @Body(new ZodValidationPipe(VenueInput)) body: VenueInput) {
    return this.venues.create(groupId, body);
  }

  @Patch(':venueId')
  @RequirePermission('venue.manage')
  update(@Param('groupId') groupId: string, @Param('venueId') venueId: string, @Body(new ZodValidationPipe(VenueInput)) body: VenueInput) {
    return this.venues.update(groupId, venueId, body);
  }

  @Delete(':venueId')
  @RequirePermission('venue.manage')
  @HttpCode(204)
  async remove(@Param('groupId') groupId: string, @Param('venueId') venueId: string) {
    await this.venues.remove(groupId, venueId);
  }
}
