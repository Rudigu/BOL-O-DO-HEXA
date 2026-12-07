package br.bolaodohexa.ui.theme

import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.ui.graphics.Color

// Bolão do Hexa — tokens de cor (fonte: brand/tokens.json)
val Noite = Color(0xFF0B0D0C)
val Superficie = Color(0xFF15181A)
val Superficie2 = Color(0xFF1E2225)
val Borda = Color(0xFF2A2F33)

val Ouro = Color(0xFFD4A537)
val OuroClaro = Color(0xFFF2CC6B)
val OuroEscuro = Color(0xFF8A6A1F)

val Verde = Color(0xFF1FA35B)
val Vermelho = Color(0xFFE5484D)

val Texto = Color(0xFFF4F1E8)
val Texto2 = Color(0xFFA7A29A)
val Mudo = Color(0xFF7C7770)

val MedalhaOuro = Ouro
val MedalhaPrata = Color(0xFFBFC5CC)
val MedalhaBronze = Color(0xFFB87333)

val HexaEscuro = darkColorScheme(
    primary = Ouro,
    onPrimary = Noite,
    primaryContainer = OuroEscuro,
    onPrimaryContainer = OuroClaro,
    secondary = Verde,
    onSecondary = Noite,
    error = Vermelho,
    background = Noite,
    onBackground = Texto,
    surface = Superficie,
    onSurface = Texto,
    surfaceVariant = Superficie2,
    onSurfaceVariant = Texto2,
    outline = Borda,
)

val HexaClaro = lightColorScheme(
    primary = OuroEscuro,
    onPrimary = Color.White,
    primaryContainer = OuroClaro,
    onPrimaryContainer = Noite,
    secondary = Color(0xFF13804A),
    error = Color(0xFFC62828),
    background = Color(0xFFFAF7EF),
    onBackground = Noite,
    surface = Color.White,
    onSurface = Noite,
    outline = Color(0xFFD9D3C4),
)
