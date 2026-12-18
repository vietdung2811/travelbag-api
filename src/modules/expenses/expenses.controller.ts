import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { TripAccessGuard } from '../../common/guards/trip-access.guard';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import {
  CreateExpenseDto,
  CreateSettlementDto,
  ExpenseResponseDto,
  ExpenseSummaryResponseDto,
  SettlementResponseDto,
  TripExpensesListResponseDto,
  UpdateExpenseDto,
} from './dto/expense.dto';
import { ExpensesService } from './expenses.service';

@ApiTags('trip-expenses')
@ApiBearerAuth()
@ApiParam({ name: 'tripId', type: String, example: 'seed-trip' })
@Controller('trips/:tripId')
@UseGuards(TripAccessGuard)
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get('expenses')
  @ApiOperation({ summary: 'List trip expenses and recorded settlements' })
  @ApiOkResponse({ type: TripExpensesListResponseDto })
  @ApiErrors(401, 404)
  list(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<TripExpensesListResponseDto> {
    return this.expenses.list(request.trip!, user.id);
  }

  @Get('expenses/summary')
  @ApiOperation({
    summary:
      'Compute exact member net balances and minimum-transfer settlement plan',
  })
  @ApiOkResponse({ type: ExpenseSummaryResponseDto })
  @ApiErrors(401, 404)
  summary(
    @Req() request: AuthenticatedRequest,
  ): Promise<ExpenseSummaryResponseDto> {
    return this.expenses.summary(request.trip!);
  }

  @Post('expenses')
  @HttpCode(201)
  @ApiOperation({
    summary:
      'Create an expense (members can only create expenses paid by themselves)',
  })
  @ApiCreatedResponse({ type: ExpenseResponseDto })
  @ApiErrors(400, 401, 403, 404, 409)
  createExpense(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Body() input: CreateExpenseDto,
  ): Promise<ExpenseResponseDto> {
    return this.expenses.createExpense(request.trip!, user.id, input);
  }

  @Patch('expenses/:expenseId')
  @ApiOperation({
    summary:
      'Update an expense with optimistic locking (members can only edit their own expenses)',
  })
  @ApiOkResponse({ type: ExpenseResponseDto })
  @ApiErrors(400, 401, 403, 404, 409)
  updateExpense(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('expenseId') expenseId: string,
    @Body() input: UpdateExpenseDto,
  ): Promise<ExpenseResponseDto> {
    return this.expenses.updateExpense(
      request.trip!,
      user.id,
      expenseId,
      input,
    );
  }

  @Delete('expenses/:expenseId')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete an expense (members can only delete their own expenses)',
  })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404)
  async deleteExpense(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('expenseId') expenseId: string,
  ): Promise<void> {
    await this.expenses.deleteExpense(request.trip!, user.id, expenseId);
  }

  @Post('settlements')
  @HttpCode(201)
  @ApiOperation({
    summary:
      'Record a settlement transfer (members can only record transfers involving themselves)',
  })
  @ApiCreatedResponse({ type: SettlementResponseDto })
  @ApiErrors(400, 401, 403, 404, 409)
  createSettlement(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Body() input: CreateSettlementDto,
  ): Promise<SettlementResponseDto> {
    return this.expenses.createSettlement(request.trip!, user.id, input);
  }

  @Delete('settlements/:settlementId')
  @HttpCode(204)
  @ApiOperation({
    summary:
      'Delete a settlement (members can only delete settlements they recorded)',
  })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404)
  async deleteSettlement(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('settlementId') settlementId: string,
  ): Promise<void> {
    await this.expenses.deleteSettlement(request.trip!, user.id, settlementId);
  }
}
