package br.bolaodohexa.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

// Coloque BebasNeue-Regular.ttf (brand/fontes) e Inter em res/font/
// como bebas_neue.ttf, inter_regular.ttf, inter_semibold.ttf, inter_bold.ttf.
val Bebas = FontFamily(Font(R.font.bebas_neue))
val Inter = FontFamily(
    Font(R.font.inter_regular, FontWeight.Normal),
    Font(R.font.inter_semibold, FontWeight.SemiBold),
    Font(R.font.inter_bold, FontWeight.Bold),
)

val HexaTypography = Typography(
    displayLarge = TextStyle(fontFamily = Bebas, fontSize = 48.sp, lineHeight = 52.sp, letterSpacing = 0.5.sp),
    headlineLarge = TextStyle(fontFamily = Bebas, fontSize = 32.sp, lineHeight = 36.sp, letterSpacing = 0.5.sp),
    headlineMedium = TextStyle(fontFamily = Bebas, fontSize = 28.sp, lineHeight = 32.sp, letterSpacing = 0.5.sp),
    titleLarge = TextStyle(fontFamily = Inter, fontWeight = FontWeight.SemiBold, fontSize = 20.sp, lineHeight = 26.sp),
    titleMedium = TextStyle(fontFamily = Inter, fontWeight = FontWeight.SemiBold, fontSize = 16.sp, lineHeight = 22.sp),
    bodyLarge = TextStyle(fontFamily = Inter, fontSize = 16.sp, lineHeight = 24.sp),
    bodyMedium = TextStyle(fontFamily = Inter, fontSize = 14.sp, lineHeight = 20.sp),
    labelLarge = TextStyle(fontFamily = Inter, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, letterSpacing = 0.2.sp),
    labelSmall = TextStyle(fontFamily = Inter, fontWeight = FontWeight.Medium, fontSize = 12.sp, letterSpacing = 0.3.sp),
)
