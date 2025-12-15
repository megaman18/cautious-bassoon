import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsNotEmpty, IsOptional, IsPositive } from 'class-validator';

export class CreateOrderDto {
  @ApiProperty({ required: false, description: 'Optional client token to vary idempotency payload' })
  @IsOptional()
  @IsNotEmpty()
  clientToken?: string;
}

export class ConfirmOrderDto {
  @ApiProperty()
  @IsInt()
  @IsPositive()
  totalCents!: number;
}

export interface OrderResponse {
  id: string;
  tenantId: string;
  status: string;
  version: number;
  totalCents?: number | null;
  createdAt?: string;
}

export interface PaginatedOrders {
  items: OrderResponse[];
  nextCursor: string | null;
}

