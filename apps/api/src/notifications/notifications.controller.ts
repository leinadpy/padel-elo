import { Body, Controller, Delete, HttpCode, Put } from '@nestjs/common';
import { PushTokenInput } from '@padel-elo/shared';
import { CurrentUser, type RequestUser } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { NotificationsService } from './notifications.service';

@Controller('me/push-token')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Put()
  @HttpCode(204)
  async register(@Body(new ZodValidationPipe(PushTokenInput)) body: PushTokenInput, @CurrentUser() user: RequestUser) {
    await this.notifications.register(user.id, body.token);
  }

  /** La app lo llama antes de cerrar sesión, para que ese teléfono deje de recibir avisos de esta cuenta. */
  @Delete()
  @HttpCode(204)
  async unregister(@Body(new ZodValidationPipe(PushTokenInput)) body: PushTokenInput, @CurrentUser() user: RequestUser) {
    await this.notifications.unregister(user.id, body.token);
  }
}
