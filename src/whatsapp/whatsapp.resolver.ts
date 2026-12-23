import { Resolver, Query, Mutation, Args, ID, Int } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { WhatsAppService } from './whatsapp.service';
import {
  WhatsAppConversation,
  WhatsAppConversationStatus,
} from './entities/whatsapp-conversation.entity';
import { WhatsAppMessage } from './entities/whatsapp-message.entity';
import {
  WhatsAppStatusResponse,
  WhatsAppCustomerContext,
} from './dto/whatsapp.types';
import {
  SendWhatsAppTemplateInput,
  StartWhatsAppChatInput,
} from './dto/send-whatsapp.input';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../users/entities/users.entity';

@Resolver()
@UseGuards(GqlAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class WhatsAppResolver {
  constructor(private readonly whatsappService: WhatsAppService) {}

  @Query(() => WhatsAppStatusResponse, {
    name: 'whatsappStatus',
    description: 'Check WhatsApp Cloud API configuration status, unread count, and templates',
  })
  async getWhatsAppStatus(): Promise<WhatsAppStatusResponse> {
    return this.whatsappService.getStatus();
  }

  @Query(() => [WhatsAppConversation], {
    name: 'whatsappConversations',
    description: 'List WhatsApp customer conversations (Admin only)',
  })
  async getConversations(
    @Args('filter', { nullable: true }) filter?: string,
    @Args('search', { nullable: true }) search?: string,
  ): Promise<WhatsAppConversation[]> {
    return this.whatsappService.getConversations(filter, search);
  }

  @Query(() => [WhatsAppMessage], {
    name: 'whatsappMessages',
    description: 'Get message thread for a WhatsApp conversation (Admin only)',
  })
  async getMessages(
    @Args('conversationId', { type: () => ID }) conversationId: string,
    @Args('limit', { type: () => Int, nullable: true, defaultValue: 100 })
    limit?: number,
  ): Promise<WhatsAppMessage[]> {
    return this.whatsappService.getMessages(conversationId, limit);
  }

  @Query(() => WhatsAppCustomerContext, {
    name: 'whatsappCustomerContext',
    description: 'Get linked customer orders, subscriptions, and 24-hour service window state',
  })
  async getCustomerContext(
    @Args('conversationId', { type: () => ID }) conversationId: string,
  ): Promise<WhatsAppCustomerContext> {
    return this.whatsappService.getCustomerContext(conversationId);
  }

  @Mutation(() => WhatsAppConversation, {
    description: 'Open or create a WhatsApp conversation thread for a phone number',
  })
  async startWhatsAppChat(
    @Args('input') input: StartWhatsAppChatInput,
  ): Promise<WhatsAppConversation> {
    return this.whatsappService.findOrCreateConversation({
      phone: input.phone,
      customerName: input.customerName,
      userId: input.userId,
    });
  }

  @Mutation(() => WhatsAppMessage, {
    description: 'Send a free-form WhatsApp reply inside the 24-hour customer service window',
  })
  async sendWhatsAppMessage(
    @Args('conversationId', { type: () => ID }) conversationId: string,
    @Args('text') text: string,
  ): Promise<WhatsAppMessage> {
    return this.whatsappService.sendAdminTextMessage(conversationId, text);
  }

  @Mutation(() => WhatsAppMessage, {
    description: 'Send a pre-approved Meta WhatsApp template message',
  })
  async sendWhatsAppTemplate(
    @Args('input') input: SendWhatsAppTemplateInput,
  ): Promise<WhatsAppMessage> {
    return this.whatsappService.sendTemplateMessage(input);
  }

  @Mutation(() => WhatsAppConversation, {
    description: 'Pause or resume the automated WhatsApp bot for a conversation',
  })
  async setConversationBotPaused(
    @Args('conversationId', { type: () => ID }) conversationId: string,
    @Args('paused') paused: boolean,
  ): Promise<WhatsAppConversation> {
    return this.whatsappService.setConversationBotPaused(conversationId, paused);
  }

  @Mutation(() => WhatsAppConversation, {
    description: 'Reset unread message counter for a WhatsApp conversation',
  })
  async markConversationRead(
    @Args('conversationId', { type: () => ID }) conversationId: string,
  ): Promise<WhatsAppConversation> {
    return this.whatsappService.markConversationRead(conversationId);
  }

  @Mutation(() => WhatsAppConversation, {
    description: 'Mark a WhatsApp conversation OPEN or RESOLVED',
  })
  async updateConversationStatus(
    @Args('conversationId', { type: () => ID }) conversationId: string,
    @Args('status', { type: () => WhatsAppConversationStatus })
    status: WhatsAppConversationStatus,
  ): Promise<WhatsAppConversation> {
    return this.whatsappService.updateConversationStatus(conversationId, status);
  }
}
